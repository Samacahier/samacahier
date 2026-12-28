// Équipe admin : rôles, permissions, protection du dernier super admin.
import { ouvrirBase, comme, verifier, terminer } from "./base-test.mjs";

const U = (n) => `20000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const ANCIEN = U(1), SA2 = U(2), SUPPORT = U(3), ANALYSTE = U(4), COMMERCANT = U(5), EPHEMERE = U(6);

const db = await ouvrirBase(process.argv[2], {
  avant: {
    "20261226100000": async (d) => {
      await d.exec(`
        insert into auth.users (id, email) select id, 'u' || right(id::text, 2) || '@test'
          from (values ('${ANCIEN}'::uuid), ('${SA2}'), ('${SUPPORT}'), ('${ANALYSTE}'), ('${COMMERCANT}'), ('${EPHEMERE}')) v(id);
        update public.profiles set role = 'admin' where id = '${ANCIEN}';
      `);
    },
  },
});

const tenter = async (uid, sql) => {
  try { await comme(db, uid, sql); return "ok"; } catch (e) { return e.code ?? e.message; }
};
const role = async (uid) => (await comme(db, uid, `select public.role_equipe() r`))[0].r;

verifier("ancien admin devenu super_admin", await role(ANCIEN), "super_admin");
verifier("commerçant sans rôle", await role(COMMERCANT), null);

// Les autres membres sont créés par le seul chemin autorisé.
await comme(db, ANCIEN, `select public.definir_role_equipe('${SA2}', 'super_admin', true)`);
await comme(db, ANCIEN, `select public.definir_role_equipe('${SUPPORT}', 'support', true)`);
await comme(db, ANCIEN, `select public.definir_role_equipe('${ANALYSTE}', 'analyste', true)`);

const MATRICE = {
  "tableau_bord.voir": ["super_admin", "support", "analyste"],
  "boutiques.voir": ["super_admin", "support"],
  "boutiques.suspendre": ["super_admin", "support"],
  "comptes.reinitialiser": ["super_admin", "support"],
  "donnees_privees.ouvrir": ["super_admin", "support"],
  "equipe.gerer": ["super_admin"],
  "audit.voir_tout": ["super_admin"],
  "audit.voir_siens": ["support"],
};
const membres = { super_admin: ANCIEN, support: SUPPORT, analyste: ANALYSTE };
const lire = async (uid, p) => (await comme(db, uid, `select public.a_permission($1) a`, [p]))[0].a;
for (const [r, uid] of Object.entries(membres)) {
  for (const [p, roles] of Object.entries(MATRICE)) {
    verifier(`matrice ${r} / ${p}`, await lire(uid, p), roles.includes(r));
  }
}
for (const p of Object.keys(MATRICE)) {
  verifier(`commerçant / ${p}`, await lire(COMMERCANT, p), false);
  verifier(`anonyme / ${p}`, await lire(null, p), false);
}
verifier("permission inconnue", await lire(ANCIEN, "inconnue.x"), false);

// Membre désactivé
await comme(db, ANCIEN, `select public.definir_role_equipe('${ANALYSTE}', 'analyste', false)`);
verifier("désactivé : role_equipe null", await role(ANALYSTE), null);
verifier("désactivé : is_admin faux", (await comme(db, ANALYSTE, `select public.is_admin() a`))[0].a, false);
verifier("actif : is_admin vrai", (await comme(db, SUPPORT, `select public.is_admin() a`))[0].a, true);

// Gestion réservée à equipe.gerer
verifier("support ne gère pas l'équipe", await tenter(SUPPORT, `select public.definir_role_equipe('${COMMERCANT}', 'support', true)`), "42501");
verifier("commerçant ne gère pas l'équipe", await tenter(COMMERCANT, `select public.definir_role_equipe('${COMMERCANT}', 'super_admin', true)`), "42501");
verifier("anonyme ne gère pas l'équipe", await tenter(null, `select public.definir_role_equipe('${COMMERCANT}', 'super_admin', true)`), "42501");
verifier("rôle invalide refusé", (await tenter(ANCIEN, `select public.definir_role_equipe('${COMMERCANT}', 'roi', true)`)) !== "ok", true);

// Lecture : un membre ne lit que sa ligne ; equipe.gerer lit tout
verifier("support lit sa seule ligne", (await comme(db, SUPPORT, `select user_id from public.equipe_admin`)).map((r) => r.user_id), [SUPPORT]);
verifier("super admin lit toute l'équipe", (await comme(db, ANCIEN, `select count(*)::int n from public.equipe_admin`))[0].n, 4);
verifier("commerçant ne lit rien", (await comme(db, COMMERCANT, `select count(*)::int n from public.equipe_admin`))[0].n, 0);

// Écriture directe refusée
verifier("insert direct refusé", await tenter(ANCIEN, `insert into public.equipe_admin (user_id, role) values ('${COMMERCANT}', 'support')`), "42501");
verifier("update direct refusé", await tenter(ANCIEN, `update public.equipe_admin set role = 'analyste' where user_id = '${SUPPORT}'`), "42501");
verifier("delete direct refusé", await tenter(ANCIEN, `delete from public.equipe_admin where user_id = '${SUPPORT}'`), "42501");

// Dernier super admin protégé : ANCIEN et SA2 actifs
await comme(db, ANCIEN, `select public.definir_role_equipe('${SA2}', 'support', true)`);
verifier("deux super admins : rétrogradation réussie", await role(SA2), "support");
verifier("dernier : rétrogradation refusée", (await tenter(ANCIEN, `select public.definir_role_equipe('${ANCIEN}', 'support', true)`)) !== "ok", true);
verifier("dernier : désactivation refusée", (await tenter(ANCIEN, `select public.definir_role_equipe('${ANCIEN}', 'super_admin', false)`)) !== "ok", true);
verifier("dernier : toujours super_admin", await role(ANCIEN), "super_admin");

// --- Journal d'audit inaltérable ---
await comme(db, ANCIEN, `select public.definir_role_equipe('${ANALYSTE}', 'analyste', true)`);
await comme(db, ANCIEN, `select public.definir_role_equipe('${EPHEMERE}', 'support', true)`);
const journaliser = (uid, ...a) =>
  comme(db, uid, `select public.journaliser_admin($1, $2, $3, $4, $5, $6) id`, a);

const [{ id: logId }] = await journaliser(SUPPORT, "suspension", "boutique", COMMERCANT, "succes", "détail", "motif x");
const ligne = (await db.query(`select * from public.admin_logs where id = $1`, [logId])).rows[0];
verifier("journaliser : rôle et résultat", [ligne.role_au_moment, ligne.resultat, ligne.admin_id], ["support", "succes", SUPPORT]);
verifier("journaliser : cible boutique => commercant_id", [ligne.cible_type, ligne.cible_id, ligne.commercant_id, ligne.motif], ["boutique", COMMERCANT, COMMERCANT, "motif x"]);
const [{ id: logId2 }] = await journaliser(SUPPORT, "x", "equipe", COMMERCANT, "refus", null, null);
verifier("journaliser : cible non boutique => commercant_id null", (await db.query(`select commercant_id c from public.admin_logs where id = $1`, [logId2])).rows[0].c, null);
await db.exec(`select set_config('request.jwt.claims', '{"session_id":"sess-1"}', false)`);
const [{ id: logId3 }] = await journaliser(EPHEMERE, "y", "boutique", COMMERCANT, "erreur", null, null);
verifier("journaliser : session_ref", (await db.query(`select session_ref s from public.admin_logs where id = $1`, [logId3])).rows[0].s, "sess-1");
await db.exec(`select set_config('request.jwt.claims', '', false)`);

verifier("non membre refusé", await tenter(COMMERCANT, `select public.journaliser_admin('a', 'boutique', null, 'succes')`), "42501");
verifier("anonyme refusé", await tenter(null, `select public.journaliser_admin('a', 'boutique', null, 'succes')`), "42501");
await comme(db, ANCIEN, `select public.definir_role_equipe('${ANALYSTE}', 'analyste', false)`);
verifier("membre désactivé refusé", await tenter(ANALYSTE, `select public.journaliser_admin('a', 'x', null, 'succes')`), "42501");
// Depuis 20261226160000 : refusé par la fonction elle-même (22023) avant la contrainte (23514).
verifier("résultat invalide refusé", await tenter(SUPPORT, `select public.journaliser_admin('a', 'x', null, 'peut-etre')`), "22023");

verifier("insert direct refusé (support)", await tenter(SUPPORT, `insert into public.admin_logs (admin_id, action) values ('${SUPPORT}', 'faux')`), "42501");
verifier("insert direct refusé (super admin)", await tenter(ANCIEN, `insert into public.admin_logs (admin_id, action) values ('${ANCIEN}', 'faux')`), "42501");

// update / delete : refusés même pour le propriétaire (trigger), y compris super admin
verifier("update refusé (super admin)", await tenter(ANCIEN, `update public.admin_logs set action = 'x'`), "42501");
verifier("delete refusé (super admin)", await tenter(ANCIEN, `delete from public.admin_logs`), "42501");
const proprio = async (sql) => { try { await db.exec(sql); return "ok"; } catch (e) { return e.code ?? e.message; } };
verifier("update refusé (propriétaire, détail)", await proprio(`update public.admin_logs set detail = 'trafiqué' where id = '${logId}'`), "42501");
verifier("update refusé (propriétaire, admin_id vers autre valeur)", await proprio(`update public.admin_logs set admin_id = '${SA2}' where id = '${logId}'`), "42501");
verifier("update refusé (null + autre colonne)", await proprio(`update public.admin_logs set admin_id = null, detail = 'z' where id = '${logId}'`), "42501");
verifier("delete refusé (propriétaire)", await proprio(`delete from public.admin_logs where id = '${logId}'`), "42501");
verifier("truncate refusé (propriétaire)", await proprio(`truncate public.admin_logs`), "42501");

// Lecture selon permission
const nbLogs = async (uid) => (await comme(db, uid, `select count(*)::int n from public.admin_logs`))[0].n;
const total = (await db.query(`select count(*)::int n from public.admin_logs`)).rows[0].n;
const siensSupport = (await db.query(`select count(*)::int n from public.admin_logs where admin_id = '${SUPPORT}'`)).rows[0].n;
verifier("super admin voit tout", await nbLogs(ANCIEN), total);
verifier("support ne voit que les siens", await nbLogs(SUPPORT), siensSupport);
verifier("support : il y a des lignes d'autres admins", siensSupport < total, true);
verifier("analyste ne voit rien", await nbLogs(ANALYSTE), 0);
verifier("commerçant ne voit rien", await nbLogs(COMMERCANT), 0);

// Cascade FK : ON DELETE SET NULL reste permis, sans autre colonne modifiée
const avant = (await db.query(`select id, action, detail, role_au_moment, resultat, created_at, cible_id from public.admin_logs where id = $1`, [logId3])).rows[0];
await db.exec(`delete from public.profiles where id = '${EPHEMERE}'`);
const apres = (await db.query(`select id, action, detail, role_au_moment, resultat, created_at, cible_id, admin_id from public.admin_logs where id = $1`, [logId3])).rows[0];
verifier("cascade profil : admin_id null", apres.admin_id, null);
const resteApres = { ...apres, admin_id: undefined };
delete resteApres.admin_id;
verifier("cascade profil : autres colonnes intactes", JSON.stringify(resteApres), JSON.stringify(avant));
await db.exec(`delete from public.commercants where id = '${COMMERCANT}'`);
verifier("cascade commerçant : commercant_id null", (await db.query(`select commercant_id c from public.admin_logs where id = $1`, [logId])).rows[0].c, null);

// --- Accès motivé et limité aux données privées des boutiques ---
const BOUT_A = U(11), BOUT_B = U(12), SUPPORT2 = U(13);
await db.exec(`
  insert into auth.users (id, email) values ('${BOUT_A}', 'a@test'), ('${BOUT_B}', 'b@test'), ('${SUPPORT2}', 's2@test');
  insert into public.commercants (id, nom_commerce) values ('${BOUT_A}', 'A'), ('${BOUT_B}', 'B') on conflict (id) do nothing;
  insert into public.ventes (commercant_id, description, prix_unitaire, montant_total)
    values ('${BOUT_A}', 'va', 100, 100), ('${BOUT_B}', 'vb', 200, 200);
  insert into public.clients (commercant_id, nom) values ('${BOUT_A}', 'ca'), ('${BOUT_B}', 'cb');
`);
await comme(db, ANCIEN, `select public.definir_role_equipe('${ANALYSTE}', 'analyste', true)`);
await comme(db, ANCIEN, `select public.definir_role_equipe('${SUPPORT2}', 'support', true)`);

const nb = async (uid, table, boutique) =>
  (await comme(db, uid, `select count(*)::int n from public.${table}${boutique ? ` where commercant_id = '${boutique}'` : ""}`))[0].n;
const ouvrir = (uid, boutique, motif) =>
  comme(db, uid, `select public.ouvrir_acces_boutique($1, $2) e`, [boutique, motif]);
const valide = async (uid, boutique) => (await comme(db, uid, `select public.acces_valide($1) v`, [boutique]))[0].v;

for (const [nom, uid] of [["support", SUPPORT], ["super admin", ANCIEN]]) {
  verifier(`sans autorisation, 0 ligne : ${nom} / ventes`, await nb(uid, "ventes"), 0);
  verifier(`sans autorisation, 0 ligne : ${nom} / clients`, await nb(uid, "clients"), 0);
}

const [{ e: expire }] = await ouvrir(SUPPORT, BOUT_A, "Réclamation client");
const minutes = (new Date(expire) - Date.now()) / 60000;
verifier("ouverture : expire dans 30 min", minutes > 29 && minutes <= 30, true);
verifier("autorisation A : ventes de A visibles", await nb(SUPPORT, "ventes", BOUT_A), 1);
verifier("autorisation A : clients de A visibles", await nb(SUPPORT, "clients", BOUT_A), 1);
verifier("autorisation A ne donne pas B (ventes)", await nb(SUPPORT, "ventes", BOUT_B), 0);
verifier("autorisation A ne donne pas B (clients)", await nb(SUPPORT, "clients", BOUT_B), 0);
verifier("autorisation propre au membre : super admin ne voit pas A", await nb(ANCIEN, "ventes", BOUT_A), 0);
verifier("acces_valide A / B", [await valide(SUPPORT, BOUT_A), await valide(SUPPORT, BOUT_B)], [true, false]);

const journal = (await db.query(
  `select action, cible_type, cible_id, motif, resultat, role_au_moment from public.admin_logs where action = 'ouvrir_acces_boutique' and admin_id = $1`,
  [SUPPORT],
)).rows;
verifier("ouverture journalisée", journal, [{ action: "ouvrir_acces_boutique", cible_type: "boutique", cible_id: BOUT_A, motif: "Réclamation client", resultat: "succes", role_au_moment: "support" }]);

await db.exec(`update public.acces_donnees_boutique set expire_le = now() - interval '1 second' where admin_id = '${SUPPORT}'`);
verifier("expiration : A redevient invisible", await nb(SUPPORT, "ventes", BOUT_A), 0);
verifier("expiration : acces_valide faux", await valide(SUPPORT, BOUT_A), false);

await ouvrir(SUPPORT, BOUT_A, "Réclamation client");
await ouvrir(SUPPORT, BOUT_B, "Vérification stock");
verifier("une boutique à la fois : B visible", await nb(SUPPORT, "ventes", BOUT_B), 1);
verifier("une boutique à la fois : A fermée", await nb(SUPPORT, "ventes", BOUT_A), 0);
verifier("une seule autorisation en cours", (await db.query(`select count(*)::int n from public.acces_donnees_boutique where admin_id = '${SUPPORT}' and expire_le > now()`)).rows[0].n, 1);

verifier("motif trop court refusé", await tenter(SUPPORT, `select public.ouvrir_acces_boutique('${BOUT_A}', 'ok')`), "22023");
verifier("motif d'espaces refusé", await tenter(SUPPORT, `select public.ouvrir_acces_boutique('${BOUT_A}', '        ')`), "22023");
verifier("motif null refusé", await tenter(SUPPORT, `select public.ouvrir_acces_boutique('${BOUT_A}', null)`), "22023");
verifier("analyste refusé", await tenter(ANALYSTE, `select public.ouvrir_acces_boutique('${BOUT_A}', 'Réclamation client')`), "42501");
verifier("commerçant refusé", await tenter(BOUT_B, `select public.ouvrir_acces_boutique('${BOUT_A}', 'Réclamation client')`), "42501");
verifier("anonyme refusé", await tenter(null, `select public.ouvrir_acces_boutique('${BOUT_A}', 'Réclamation client')`), "42501");
verifier("boutique inconnue refusée", await tenter(SUPPORT, `select public.ouvrir_acces_boutique('${U(99)}', 'Réclamation client')`), "P0002");
verifier("refus : B toujours ouverte, rien d'autre créé", (await db.query(`select commercant_id c from public.acces_donnees_boutique where admin_id = '${SUPPORT}' and expire_le > now()`)).rows.map((r) => r.c), [BOUT_B]);

// Rôle anon (clé publique sans session) : aucun droit d'exécution.
const enAnon = async (sql) => {
  await db.exec(`set role anon; select set_config('test.uid', '', false);`);
  try { await db.query(sql); return "ok"; } catch (e) { return e.code ?? e.message; } finally { await db.exec(`reset role;`); }
};
verifier("rôle anon : ouvrir_acces_boutique non exécutable", await enAnon(`select public.ouvrir_acces_boutique('${BOUT_A}', 'Réclamation client')`), "42501");
verifier("rôle anon : acces_valide non exécutable", await enAnon(`select public.acces_valide('${BOUT_A}')`), "42501");

// Table des autorisations : aucun accès direct
verifier("table : lecture directe refusée", await tenter(SUPPORT, `select * from public.acces_donnees_boutique`), "42501");
verifier("table : insert direct refusé", await tenter(SUPPORT, `insert into public.acces_donnees_boutique (admin_id, commercant_id, motif, expire_le) values ('${SUPPORT}', '${BOUT_A}', 'xxxxx', now() + interval '1 day')`), "42501");
verifier("table : prolongation directe refusée", await tenter(SUPPORT, `update public.acces_donnees_boutique set expire_le = now() + interval '1 day'`), "42501");

// Membre désactivé, puis rétrogradé : l'autorisation en cours ne vaut plus.
await ouvrir(SUPPORT2, BOUT_A, "Réclamation client");
verifier("support2 : A visible", await valide(SUPPORT2, BOUT_A), true);
await comme(db, ANCIEN, `select public.definir_role_equipe('${SUPPORT2}', 'support', false)`);
verifier("membre désactivé : acces_valide faux", await valide(SUPPORT2, BOUT_A), false);
verifier("membre désactivé : 0 vente", await nb(SUPPORT2, "ventes", BOUT_A), 0);
await comme(db, ANCIEN, `select public.definir_role_equipe('${SUPPORT2}', 'analyste', true)`);
verifier("membre rétrogradé analyste : acces_valide faux", await valide(SUPPORT2, BOUT_A), false);

// Écriture : l'équipe n'écrit plus, même avec une autorisation valide.
await ouvrir(ANCIEN, BOUT_A, "Correction demandée");
verifier("super admin autorisé lit A", await nb(ANCIEN, "ventes", BOUT_A), 1);
const touchees = async (uid, sql) => (await comme(db, uid, sql)).length;
verifier("admin n'écrit plus : update ventes 0 ligne", await touchees(ANCIEN, `update public.ventes set description = 'pirate' returning id`), 0);
verifier("admin n'écrit plus : update clients 0 ligne", await touchees(ANCIEN, `update public.clients set nom = 'pirate' returning id`), 0);
verifier("admin n'écrit plus : delete ventes 0 ligne", await touchees(ANCIEN, `delete from public.ventes returning id`), 0);
verifier("admin n'écrit plus : insert ventes refusé", await tenter(ANCIEN, `insert into public.ventes (commercant_id, description, prix_unitaire, montant_total) values ('${BOUT_A}', 'x', 1, 1)`), "42501");
verifier("ventes intactes", (await db.query(`select count(*)::int n from public.ventes where description = 'pirate'`)).rows[0].n, 0);

verifier("propriétaire lit ses ventes", await nb(BOUT_A, "ventes"), 1);
verifier("propriétaire ne lit pas B", await nb(BOUT_A, "ventes", BOUT_B), 0);
verifier("propriétaire écrit ses ventes", await touchees(BOUT_A, `update public.ventes set description = 'va2' returning id`), 1);
verifier("propriétaire insère une vente", await tenter(BOUT_A, `insert into public.ventes (commercant_id, description, prix_unitaire, montant_total) values ('${BOUT_A}', 'va3', 1, 1)`), "ok");
verifier("propriétaire supprime une vente", await touchees(BOUT_A, `delete from public.ventes where description = 'va3' returning id`), 1);

// Identité des boutiques : réservée à boutiques.voir
// handle_new_user crée aussi une fiche commerçant au membre : on exclut la sienne.
verifier("analyste ne lit pas commercants", (await comme(db, ANALYSTE, `select count(*)::int n from public.commercants where id <> '${ANALYSTE}'`))[0].n, 0);
verifier("analyste ne lit pas les profils des autres", (await comme(db, ANALYSTE, `select count(*)::int n from public.profiles where id <> '${ANALYSTE}'`))[0].n, 0);
// Depuis 20261226140000 : plus aucune lecture directe de la fiche d'un autre
// (elle contient les soldes initiaux) ; l'équipe passe par admin_fiche_boutique.
verifier("support ne lit plus commercants en direct", (await comme(db, SUPPORT, `select count(*)::int n from public.commercants where id in ('${BOUT_A}', '${BOUT_B}')`))[0].n, 0);
verifier("super admin ne lit plus commercants en direct", (await comme(db, ANCIEN, `select count(*)::int n from public.commercants where id <> '${ANCIEN}'`))[0].n, 0);
verifier("support lit les profils", (await comme(db, SUPPORT, `select count(*)::int n from public.profiles where id in ('${BOUT_A}', '${BOUT_B}')`))[0].n, 2);
verifier("commerçant ne lit que sa fiche", (await comme(db, BOUT_A, `select id from public.commercants`)).map((r) => r.id), [BOUT_A]);
const definirActif = (uid, boutique, actif, motif) =>
  comme(db, uid, `select public.admin_definir_actif($1, $2, $3) a`, [boutique, actif, motif]);
verifier("support : update direct sans effet (0 ligne)", await touchees(SUPPORT, `update public.commercants set actif = false where id = '${BOUT_B}' returning id`), 0);
await definirActif(SUPPORT, BOUT_B, false, "Fraude signalée");
verifier("support suspend une boutique (admin_definir_actif)", (await db.query(`select actif from public.commercants where id = '${BOUT_B}'`)).rows[0].actif, false);
verifier("analyste ne suspend pas", await touchees(ANALYSTE, `update public.commercants set actif = true where id = '${BOUT_B}' returning id`), 0);
verifier("commerçant ne se réactive pas", await tenter(BOUT_B, `update public.commercants set actif = true where id = '${BOUT_B}'`), "42501");
verifier("analyste ne supprime pas de boutique", await touchees(ANALYSTE, `delete from public.commercants where id = '${BOUT_B}' returning id`), 0);
verifier("support ne modifie pas le profil d'un commerçant", await touchees(SUPPORT, `update public.profiles set nom = 'x' where id = '${BOUT_A}' returning id`), 0);
verifier("analyste ne se donne pas le rôle admin", await tenter(ANALYSTE, `update public.profiles set role = 'admin' where id = '${ANALYSTE}'`), "42501");

// Fiche d'une autre boutique : l'équipe ne change que « actif », et seulement
// par admin_definir_actif (un update direct ne voit plus la ligne).
await definirActif(SUPPORT, BOUT_B, true, "Fraude écartée");
verifier("support réactive une boutique", (await db.query(`select actif from public.commercants where id = '${BOUT_B}'`)).rows[0].actif, true);
await definirActif(ANCIEN, BOUT_B, false, "Contrôle qualité");
verifier("super admin change actif", (await db.query(`select actif from public.commercants where id = '${BOUT_B}'`)).rows[0].actif, false);
const ficheB = async () => (await db.query(`select to_jsonb(c) j from public.commercants c where id = '${BOUT_B}'`)).rows[0].j;
const ficheBAvant = await ficheB();
for (const [col, val] of [["solde_initial_caisse", "999999"], ["solde_initial_poche", "999999"], ["telephone", "'770000000'"], ["telephone_pro", "'770000000'"], ["nom_commerce", "'Piratée'"]]) {
  verifier(`support ne modifie pas ${col} (0 ligne)`, await touchees(SUPPORT, `update public.commercants set ${col} = ${val} where id = '${BOUT_B}' returning id`), 0);
}
verifier("super admin ne modifie pas un solde (0 ligne)", await touchees(ANCIEN, `update public.commercants set solde_initial_caisse = 1, actif = true where id = '${BOUT_B}' returning id`), 0);
verifier("fiche B intacte", await ficheB(), ficheBAvant);
verifier("propriétaire modifie ses infos", await touchees(BOUT_A, `update public.commercants set nom_commerce = 'A2', telephone_pro = '771111111', solde_initial_caisse = 5000 where id = '${BOUT_A}' returning id`), 1);
verifier("propriétaire ne change pas son actif", await tenter(BOUT_A, `update public.commercants set actif = false where id = '${BOUT_A}'`), "42501");
// Chemin security definer (propriétaire de la fonction) toujours permis.
verifier("reserver_notification_inscription (definer) marche", (await db.query(`select nom_commerce from public.reserver_notification_inscription('${BOUT_A}')`)).rows.map((r) => r.nom_commerce), ["A2"]);

// Ouverture sérialisée par membre : le verrou consultatif est pris dans la transaction.
await db.exec(`begin; set local role authenticated; select set_config('test.uid', '${SUPPORT}', true);`);
await db.query(`select public.ouvrir_acces_boutique('${BOUT_A}', 'Contrôle verrou')`);
const verrous = (await db.query(`select count(*)::int n from pg_locks where locktype = 'advisory' and granted and pid = pg_backend_pid()`)).rows[0].n;
await db.exec(`commit;`);
verifier("ouverture : verrou par membre pris", verrous, 1);
verifier("ouverture : verrou relâché au commit", (await db.query(`select count(*)::int n from pg_locks where locktype = 'advisory'`)).rows[0].n, 0);
await ouvrir(SUPPORT, BOUT_B, "Vérification stock");
verifier("A puis B : exactement une autorisation active (B)", (await db.query(`select commercant_id c from public.acces_donnees_boutique where admin_id = '${SUPPORT}' and expire_le > now()`)).rows.map((r) => r.c), [BOUT_B]);

// --- Agrégats sans données privées ---
// État : SUPPORT a une autorisation sur B, ANCIEN sur A ; ANALYSTE actif.
const PERIODE = `date_trunc('month', current_date)::date, (date_trunc('month', current_date) + interval '1 month')::date`;
const caMoisReel = Number((await db.query(`select coalesce(sum(montant_total), 0) s from public.ventes where date_vente >= date_trunc('month', current_date)::date`)).rows[0].s);
const nbBoutiques = (await db.query(`select count(*)::int n from public.commercants`)).rows[0].n;
// Depuis 20261226150000, les compteurs ne comptent plus les fiches des membres de l'équipe.
const nbHorsEquipe = (await db.query(`select count(*)::int n from public.commercants where id not in (select user_id from public.equipe_admin)`)).rows[0].n;

// Plateforme entière : tableau_bord.voir (analyste compris).
for (const [nom, uid] of [["analyste", ANALYSTE], ["support", SUPPORT], ["super admin", ANCIEN]]) {
  const [{ k }] = await comme(db, uid, `select public.admin_kpis() k`);
  verifier(`${nom} : admin_kpis, mêmes chiffres que la base`, [k.total_commercants, Number(k.ca_cumule_mois)], [nbHorsEquipe, caMoisReel]);
  const mois = await comme(db, uid, `select ca from public.admin_ca_par_mois(6)`);
  verifier(`${nom} : admin_ca_par_mois, mois en cours`, Number(mois[5].ca), caMoisReel);
  const [{ c }] = await comme(db, uid, `select public.admin_activite_compteurs() c`);
  verifier(`${nom} : admin_activite_compteurs total`, c.total, nbHorsEquipe);
}

// Fonctions admin : refus précis pour qui n'a pas la permission.
const APPELS = {
  admin_kpis: `select public.admin_kpis()`,
  admin_ca_par_mois: `select * from public.admin_ca_par_mois(6)`,
  admin_activite_compteurs: `select public.admin_activite_compteurs()`,
  admin_activite_commercants: `select * from public.admin_activite_commercants()`,
  admin_ca_par_commercant: `select * from public.admin_ca_par_commercant(${PERIODE})`,
  admin_boutiques: `select * from public.admin_boutiques(null, 'tous', 10, 0)`,
  admin_fiche_boutique: `select * from public.admin_fiche_boutique('${BOUT_A}')`,
  admin_noms_boutiques: `select * from public.admin_noms_boutiques(array['${BOUT_A}'::uuid])`,
  admin_definir_actif: `select public.admin_definir_actif('${BOUT_A}', true, 'Motif valable')`,
  admin_reinitialiser_code: `select * from public.admin_reinitialiser_code('${BOUT_A}', false)`,
  admin_liberer_numero: `select * from public.admin_reinitialiser_code('${BOUT_A}', true)`,
};
const RESERVES_BOUTIQUES = ["admin_activite_commercants", "admin_ca_par_commercant", "admin_boutiques", "admin_fiche_boutique", "admin_noms_boutiques", "admin_definir_actif", "admin_reinitialiser_code", "admin_liberer_numero"];
for (const [nom, sql] of Object.entries(APPELS)) {
  verifier(`${nom} : commerçant refusé`, await tenter(BOUT_A, sql), "42501");
  verifier(`${nom} : anonyme (uid vide) refusé`, await tenter(null, sql), "42501");
  verifier(`${nom} : rôle anon refusé`, await enAnon(sql), "42501");
  if (RESERVES_BOUTIQUES.includes(nom)) verifier(`${nom} : analyste refusé`, await tenter(ANALYSTE, sql), "42501");
}

// Identité et activité par boutique : boutiques.voir.
verifier("support : admin_activite_commercants", (await comme(db, SUPPORT, `select count(*)::int n from public.admin_activite_commercants('tous', null, 10000, 0)`))[0].n, nbHorsEquipe);

// Montant par boutique : seulement avec une autorisation valide.
const caPar = async (uid) => Object.fromEntries((await comme(db, uid, `select commercant_id, ca, nombre_ventes from public.admin_ca_par_commercant(${PERIODE}) where commercant_id in ('${BOUT_A}', '${BOUT_B}')`))
  .map((r) => [r.commercant_id, [r.ca === null ? null : Number(r.ca), Number(r.nombre_ventes)]]));
verifier("admin_ca_par_commercant : support autorisé sur B seulement", await caPar(SUPPORT), { [BOUT_A]: [null, 1], [BOUT_B]: [200, 1] });
verifier("admin_ca_par_commercant : super admin autorisé sur A seulement", await caPar(ANCIEN), { [BOUT_A]: [100, 1], [BOUT_B]: [null, 1] });
await db.exec(`update public.acces_donnees_boutique set expire_le = now() where admin_id = '${SUPPORT}'`);
verifier("admin_ca_par_commercant : autorisation expirée, montant masqué", await caPar(SUPPORT), { [BOUT_A]: [null, 1], [BOUT_B]: [null, 1] });

// Liste des boutiques : aucune colonne d'argent, la vue qui exposait les soldes a disparu.
verifier("vue admin_commercants_overview supprimée", (await db.query(`select to_regclass('public.admin_commercants_overview') v`)).rows[0].v, null);
verifier("admin_commercants_liste remplacée par admin_boutiques", (await db.query(`select count(*)::int n from pg_proc where proname = 'admin_commercants_liste'`)).rows[0].n, 0);
// Les comptes de l'équipe (fiche créée par handle_new_user) ne sont pas des boutiques.
const nbVraiesBoutiques = (await db.query(`select count(*)::int n from public.commercants where id not in (select user_id from public.equipe_admin)`)).rows[0].n;
verifier("jeu de test : des fiches de membres existent", nbVraiesBoutiques < nbBoutiques, true);
const liste = await comme(db, SUPPORT, `select * from public.admin_boutiques(null, 'tous', 100, 0)`);
verifier("liste : toutes les boutiques, sans les membres", [liste.length, Number(liste[0].nb_total)], [nbVraiesBoutiques, nbVraiesBoutiques]);
verifier("liste : recherche par nom", (await comme(db, SUPPORT, `select nom_commerce from public.admin_boutiques('A2', 'tous', 10, 0)`)).map((r) => r.nom_commerce), ["A2"]);
verifier("liste : filtre suspendue", (await comme(db, SUPPORT, `select id from public.admin_boutiques(null, 'suspendue', 10, 0)`)).map((r) => r.id), [BOUT_B]);
verifier("liste : % cherché littéralement", (await comme(db, SUPPORT, `select count(*)::int n from public.admin_boutiques('%', 'tous', 10, 0)`))[0].n, 0);
verifier("liste : _ cherché littéralement", (await comme(db, SUPPORT, `select count(*)::int n from public.admin_boutiques('_', 'tous', 10, 0)`))[0].n, 0);

// Code de l'app : comptes.reinitialiser (le support réussit, l'analyste est refusé plus haut).
await db.query(`select public.definir_code($1, '77 555 44 33', '4829')`, [BOUT_A]);
const [reinit] = await comme(db, SUPPORT, `select code, telephone from public.admin_reinitialiser_code('${BOUT_A}', false, 'Code oublié')`);
verifier("support réinitialise un code", /^\d{4}$/.test(reinit.code), true);
verifier("support libère un numéro", (await comme(db, SUPPORT, `select code from public.admin_reinitialiser_code('${BOUT_A}', true, 'Numéro réattribué')`)).length, 1);
verifier("numéro libéré", (await db.query(`select count(*)::int n from public.codes_acces where user_id = '${BOUT_A}'`)).rows[0].n, 0);

// Mode maintenance : plus aucune écriture directe (depuis 20261226160000), même
// pour un super admin ; seule voie : admin_definir_maintenance (journalisée).
const basculer = (uid) => tenter(uid, `update public.parametres_plateforme set maintenance_active = not maintenance_active where id = 1`);
verifier("maintenance : analyste refusé", await basculer(ANALYSTE), "42501");
verifier("maintenance : support refusé", await basculer(SUPPORT), "42501");
verifier("maintenance : super admin, update direct refusé", await basculer(ANCIEN), "42501");
verifier("maintenance : commerçant refusé", await basculer(BOUT_A), "42501");
verifier("maintenance : état inchangé", (await db.query(`select maintenance_active a from public.parametres_plateforme`)).rows[0].a, false);
verifier("maintenance : lecture toujours permise (anon)", await enAnon(`select maintenance_active from public.parametres_plateforme`), "ok");
const nbLogsM = async () => (await db.query(`select count(*)::int n from public.admin_logs`)).rows[0].n;
const logsAvantM = await nbLogsM();
await comme(db, ANCIEN, `select public.admin_definir_maintenance(true, '  Mise à jour  ')`);
const etatM = (await db.query(`select maintenance_active, maintenance_message, updated_by from public.parametres_plateforme`)).rows[0];
verifier("admin_definir_maintenance : super admin active", etatM, { maintenance_active: true, maintenance_message: "Mise à jour", updated_by: ANCIEN });
const [logM] = (await db.query(`select action, cible_type, cible_id, resultat, role_au_moment, admin_id from public.admin_logs order by created_at desc, id desc limit 1`)).rows;
verifier("admin_definir_maintenance : une ligne de journal", [await nbLogsM() - logsAvantM, logM],
  [1, { action: "maintenance_activee", cible_type: "plateforme", cible_id: null, resultat: "succes", role_au_moment: "super_admin", admin_id: ANCIEN }]);
const logsAvantRefusM = await nbLogsM();
for (const [nom, uid] of [["support", SUPPORT], ["analyste", ANALYSTE], ["commerçant", BOUT_A], ["uid vide", null]]) {
  verifier(`admin_definir_maintenance : ${nom} refusé`, await tenter(uid, `select public.admin_definir_maintenance(false)`), "42501");
}
verifier("admin_definir_maintenance : rôle anon refusé", await enAnon(`select public.admin_definir_maintenance(false)`), "42501");
verifier("admin_definir_maintenance : statut manquant", await tenter(ANCIEN, `select public.admin_definir_maintenance(null)`), "22023");
verifier("admin_definir_maintenance : refus sans effet", [(await db.query(`select maintenance_active a from public.parametres_plateforme`)).rows[0].a, await nbLogsM() - logsAvantRefusM], [true, 0]);
await comme(db, ANCIEN, `select public.admin_definir_maintenance(false)`);
verifier("admin_definir_maintenance : désactivation journalisée", [(await db.query(`select maintenance_active a, maintenance_message m from public.parametres_plateforme`)).rows[0], (await db.query(`select action from public.admin_logs order by created_at desc, id desc limit 1`)).rows[0].action],
  [{ a: false, m: null }, "maintenance_desactivee"]);

// --- Boutiques : liste filtrée, fiche, suspension, accès motivé ---
// 1500 boutiques de plus (au-delà de la limite de 1000 lignes de l'API) :
// 1..100 ont vendu il y a 2 jours, 101..200 il y a 30 jours, les autres
// jamais ; 1..10 sont suspendues ; la boutique 1 a 3 produits.
const M = (i) => `30000000-0000-0000-0000-${String(i).padStart(12, "0")}`;
await db.exec(`
  insert into auth.users (id, email)
    select ('30000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'm' || i || '@test' from generate_series(1, 1500) i;
  insert into public.commercants (id, nom_commerce)
    select id, 'x' from auth.users where email like 'm%@test' on conflict (id) do nothing;
  update public.commercants c set
    nom_commerce = 'Masse ' || right(c.id::text, 4),
    telephone_pro = '77' || right(c.id::text, 7),
    created_at = now() - interval '60 days',
    actif = right(c.id::text, 12)::int > 10
  where c.id::text like '30000000-%';
  insert into public.ventes (commercant_id, description, prix_unitaire, montant_total, created_at)
    select ('30000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'v', 10, 10,
           now() - case when i <= 100 then interval '2 days' else interval '30 days' end
    from generate_series(1, 200) i;
  insert into public.stocks (commercant_id, nom_article)
    select '${M(1)}', 'p' || i from generate_series(1, 3) i;
`);

const boutiques = (uid, recherche, statut, limite, decalage) =>
  comme(db, uid, `select * from public.admin_boutiques($1, $2, $3, $4)`, [recherche, statut, limite, decalage]);
const compter = async (sql) => (await db.query(sql)).rows[0].n;
const ACTIVITE = `greatest(
  (select max(x.created_at) from public.ventes x where x.commercant_id = c.id),
  (select max(x.created_at) from public.depenses x where x.commercant_id = c.id),
  (select max(x.created_at) from public.caisse x where x.commercant_id = c.id))`;
const attendu = {
  tous: await compter(`select count(*)::int n from public.commercants c where true and c.id not in (select user_id from public.equipe_admin)`),
  suspendue: await compter(`select count(*)::int n from public.commercants c where not actif and c.id not in (select user_id from public.equipe_admin)`),
  jamais_vendu: await compter(`select count(*)::int n from public.commercants c where not exists (select 1 from public.ventes v where v.commercant_id = c.id) and c.id not in (select user_id from public.equipe_admin)`),
  inactive_14j: await compter(`select count(*)::int n from public.commercants c where coalesce(${ACTIVITE}, c.created_at) < now() - interval '14 days' and c.id not in (select user_id from public.equipe_admin)`),
  active: await compter(`select count(*)::int n from public.commercants c where c.actif and coalesce(${ACTIVITE}, c.created_at) >= now() - interval '14 days' and c.id not in (select user_id from public.equipe_admin)`),
};
verifier("jeu de test : plus de 1000 boutiques", attendu.tous > 1500, true);

// Pagination au-delà de 1000 lignes : chaque page est complète, rien ne manque.
const page2 = await boutiques(SUPPORT, null, "tous", 100, 100);
verifier("pagination : page 2 complète", [page2.length, Number(page2[0].nb_total)], [100, attendu.tous]);
const derniere = await boutiques(SUPPORT, null, "tous", 100, 1400);
verifier("pagination : page au-delà de 1000 lignes complète", derniere.length, 100);
const vus = new Set();
for (let d = 0; d < attendu.tous; d += 100) {
  for (const r of await boutiques(SUPPORT, null, "tous", 100, d)) vus.add(r.id);
}
verifier("pagination : toutes les boutiques, sans doublon", vus.size, attendu.tous);
verifier("pagination : limite plafonnée à 100", (await boutiques(SUPPORT, null, "tous", 5000, 0)).length, 100);

// Tri par dernière activité, la plus récente d'abord.
const p1 = await boutiques(SUPPORT, null, "tous", 100, 0);
const cle = (r) => new Date(r.derniere_activite ?? r.cree_le).getTime();
verifier("tri : dernière activité décroissante", p1.every((r, i) => i === 0 || cle(p1[i - 1]) >= cle(r)), true);

// Aucun montant : exactement les colonnes prévues.
verifier("admin_boutiques : aucune colonne d'argent", Object.keys(p1[0]),
  ["id", "nom_commerce", "telephone_pro", "actif", "cree_le", "derniere_activite", "nb_ventes", "nb_produits", "nb_total"]);

// Filtres : même nombre que la base, et chaque ligne respecte le filtre.
for (const statut of ["tous", "active", "suspendue", "jamais_vendu", "inactive_14j"]) {
  const lignes = await boutiques(SUPPORT, null, statut, 100, 0);
  verifier(`filtre ${statut} : nb_total`, Number(lignes[0]?.nb_total ?? 0), attendu[statut]);
}
const tousJamais = [];
for (let d = 0; d < attendu.jamais_vendu; d += 100) tousJamais.push(...(await boutiques(SUPPORT, null, "jamais_vendu", 100, d)));
verifier("filtre jamais_vendu ne renvoie que les boutiques sans vente", [tousJamais.length, tousJamais.every((r) => Number(r.nb_ventes) === 0)], [attendu.jamais_vendu, true]);
verifier("filtre jamais_vendu : une boutique qui a vendu il y a 30 jours n'y est pas", tousJamais.some((r) => r.id === M(150)), false);
verifier("filtre suspendue : seulement des comptes suspendus", (await boutiques(SUPPORT, null, "suspendue", 100, 0)).every((r) => r.actif === false), true);
const actives = await boutiques(SUPPORT, null, "active", 100, 0);
verifier("filtre active : comptes actifs, activité récente", actives.every((r) => r.actif && Date.now() - cle(r) < 14 * 86400000), true);
verifier("filtre active : boutique suspendue exclue", actives.some((r) => r.id === M(5)), false);
const inactives = [];
for (let d = 0; d < attendu.inactive_14j; d += 100) inactives.push(...(await boutiques(SUPPORT, null, "inactive_14j", 100, d)));
verifier("filtre inactive_14j : boutique qui a vendu il y a 30 jours incluse", inactives.some((r) => r.id === M(150)), true);
verifier("filtre inactive_14j : boutique active exclue", inactives.some((r) => r.id === M(50)), false);
verifier("statut inconnu refusé", await tenter(SUPPORT, `select * from public.admin_boutiques(null, 'riche', 10, 0)`), "22023");

// Recherche par téléphone, quel que soit le format saisi.
for (const saisie of ["770001500", "77 000 15 00", "+221770001500", "221 77 000 15 00"]) {
  verifier(`recherche par téléphone « ${saisie} »`, (await boutiques(SUPPORT, saisie, "tous", 10, 0)).map((r) => r.id), [M(1500)]);
}
verifier("recherche par nom", (await boutiques(SUPPORT, "Masse 1499", "tous", 10, 0)).map((r) => r.id), [M(1499)]);
verifier("recherche combinée au filtre", (await boutiques(SUPPORT, "Masse 0005", "active", 10, 0)).length, 0);
const [b1] = await boutiques(SUPPORT, "Masse 0001", "tous", 10, 0);
verifier("compteurs de la boutique 1", [b1.id, Number(b1.nb_ventes), Number(b1.nb_produits)], [M(1), 1, 3]);

// Fiche : lecture directe fermée, fonction sans argent.
verifier("support : 0 ligne de commercants en direct", (await comme(db, SUPPORT, `select count(*)::int n from public.commercants where id <> '${SUPPORT}'`))[0].n, 0);
await db.exec(`update public.commercants set solde_initial_caisse = 123456, solde_initial_poche = 654321, activite = 'Épicerie' where id = '${M(1)}'`);
const fiche = await comme(db, SUPPORT, `select * from public.admin_fiche_boutique($1)`, [M(1)]);
verifier("admin_fiche_boutique : une ligne", [fiche.length, fiche[0]?.nom_commerce, fiche[0]?.activite], [1, "Masse 0001", "Épicerie"]);
verifier("admin_fiche_boutique : compteurs", [Number(fiche[0].nb_ventes), Number(fiche[0].nb_produits), fiche[0].actif], [1, 3, false]);
verifier("admin_fiche_boutique : aucune colonne d'argent", Object.keys(fiche[0]).filter((c) => /solde|chiffre|^ca$|montant|credit|creance/.test(c)), []);
verifier("admin_fiche_boutique : aucun montant dans les valeurs", JSON.stringify(fiche[0]).includes("123456") || JSON.stringify(fiche[0]).includes("654321"), false);
verifier("admin_fiche_boutique : boutique inconnue, 0 ligne", (await comme(db, SUPPORT, `select * from public.admin_fiche_boutique($1)`, [U(98)])).length, 0);
verifier("admin_fiche_boutique : super admin", (await comme(db, ANCIEN, `select id from public.admin_fiche_boutique($1)`, [M(1)])).length, 1);

// Propriétaire : lit et modifie toujours sa fiche entière.
const propre = await comme(db, M(1), `select id, solde_initial_caisse from public.commercants`);
verifier("propriétaire lit sa ligne (soldes compris)", [propre.length, propre[0]?.id, Number(propre[0]?.solde_initial_caisse)], [1, M(1), 123456]);
verifier("propriétaire modifie sa ligne", await touchees(M(1), `update public.commercants set devise = 'FCFA', ville_region = 'Dakar' where id = '${M(1)}' returning id`), 1);

// Noms des boutiques (journal, rapports).
verifier("admin_noms_boutiques : par identifiants", (await comme(db, SUPPORT, `select id, nom_commerce from public.admin_noms_boutiques($1) order by nom_commerce`, [[M(2), M(1)]])).map((r) => r.nom_commerce), ["Masse 0001", "Masse 0002"]);
verifier("admin_noms_boutiques : null = toutes", (await comme(db, SUPPORT, `select count(*)::int n from public.admin_noms_boutiques(null)`))[0].n, attendu.tous);
verifier("admin_noms_boutiques : colonnes", Object.keys((await comme(db, SUPPORT, `select * from public.admin_noms_boutiques($1)`, [[M(1)]]))[0]), ["id", "nom_commerce"]);

// Suspension : admin_definir_actif, motif obligatoire, journalisée en SQL.
const logsAvantActif = await compter(`select count(*)::int n from public.admin_logs`);
await definirActif(SUPPORT, M(20), false, "Compte frauduleux");
verifier("admin_definir_actif : support suspend", (await db.query(`select actif from public.commercants where id = '${M(20)}'`)).rows[0].actif, false);
const [logActif] = (await db.query(`select action, cible_type, cible_id, commercant_id, motif, resultat, role_au_moment, admin_id from public.admin_logs order by created_at desc, id desc limit 1`)).rows;
verifier("admin_definir_actif : une ligne de journal avec le motif", [await compter(`select count(*)::int n from public.admin_logs`) - logsAvantActif, logActif],
  [1, { action: "desactivation", cible_type: "boutique", cible_id: M(20), commercant_id: M(20), motif: "Compte frauduleux", resultat: "succes", role_au_moment: "support", admin_id: SUPPORT }]);
await definirActif(SUPPORT, M(20), true, "Fraude écartée");
verifier("admin_definir_actif : support réactive", (await db.query(`select actif from public.commercants where id = '${M(20)}'`)).rows[0].actif, true);
verifier("admin_definir_actif : réactivation journalisée", (await db.query(`select action from public.admin_logs order by created_at desc, id desc limit 1`)).rows[0].action, "activation");
const logsAvantRefus = await compter(`select count(*)::int n from public.admin_logs`);
verifier("admin_definir_actif : motif trop court refusé", await tenter(SUPPORT, `select public.admin_definir_actif('${M(20)}', false, 'a b c')`), "22023");
verifier("admin_definir_actif : motif absent refusé", await tenter(SUPPORT, `select public.admin_definir_actif('${M(20)}', false)`), "22023");
verifier("admin_definir_actif : analyste refusé", await tenter(ANALYSTE, `select public.admin_definir_actif('${M(20)}', false, 'Motif valable')`), "42501");
verifier("admin_definir_actif : commerçant refusé (sa propre boutique)", await tenter(M(5), `select public.admin_definir_actif('${M(5)}', true, 'Motif valable')`), "42501");
verifier("admin_definir_actif : uid vide refusé", await tenter(null, `select public.admin_definir_actif('${M(20)}', false, 'Motif valable')`), "42501");
verifier("admin_definir_actif : rôle anon refusé", await enAnon(`select public.admin_definir_actif('${M(20)}', false, 'Motif valable')`), "42501");
verifier("admin_definir_actif : boutique inconnue", await tenter(SUPPORT, `select public.admin_definir_actif('${U(98)}', false, 'Motif valable')`), "P0002");
verifier("admin_definir_actif : refus sans effet", [(await db.query(`select actif from public.commercants where id = '${M(20)}'`)).rows[0].actif, await compter(`select count(*)::int n from public.admin_logs`) - logsAvantRefus], [true, 0]);

// Soldes initiaux et expiration : seulement avec une autorisation en cours.
verifier("admin_soldes_initiaux : sans autorisation refusé", await tenter(SUPPORT2, `select * from public.admin_soldes_initiaux('${M(1)}')`), "42501");
await comme(db, ANCIEN, `select public.definir_role_equipe('${SUPPORT2}', 'support', true)`);
verifier("admin_soldes_initiaux : support sans autorisation refusé", await tenter(SUPPORT2, `select * from public.admin_soldes_initiaux('${M(1)}')`), "42501");
verifier("acces_expiration : sans autorisation, null", (await comme(db, SUPPORT2, `select public.acces_expiration($1) e`, [M(1)]))[0].e, null);
await ouvrir(SUPPORT2, M(1), "Réclamation du commerçant");
const [soldes] = await comme(db, SUPPORT2, `select * from public.admin_soldes_initiaux($1)`, [M(1)]);
verifier("admin_soldes_initiaux : avec autorisation", [Number(soldes.solde_initial_caisse), Number(soldes.solde_initial_poche)], [123456, 654321]);
const [{ e: expiration }] = await comme(db, SUPPORT2, `select public.acces_expiration($1) e`, [M(1)]);
const reste = (new Date(expiration) - Date.now()) / 60000;
verifier("acces_expiration : dans 30 min", reste > 29 && reste <= 30, true);
verifier("acces_expiration : autre boutique, null", (await comme(db, SUPPORT2, `select public.acces_expiration($1) e`, [M(2)]))[0].e, null);
verifier("admin_soldes_initiaux : autre boutique refusée", await tenter(SUPPORT2, `select * from public.admin_soldes_initiaux('${M(2)}')`), "42501");
verifier("admin_soldes_initiaux : analyste refusé", await tenter(ANALYSTE, `select * from public.admin_soldes_initiaux('${M(1)}')`), "42501");
verifier("admin_soldes_initiaux : rôle anon refusé", await enAnon(`select * from public.admin_soldes_initiaux('${M(1)}')`), "42501");
verifier("acces_expiration : rôle anon refusé", await enAnon(`select public.acces_expiration('${M(1)}')`), "42501");
verifier("acces_expiration : analyste, null", (await comme(db, ANALYSTE, `select public.acces_expiration($1) e`, [M(1)]))[0].e, null);

// Réinitialisation du code avec motif : une seule ligne de journal, motif compris.
await db.query(`select public.definir_code($1, '77 666 55 44', '4829')`, [M(30)]);
const logsAvantReinit = await compter(`select count(*)::int n from public.admin_logs`);
await comme(db, SUPPORT, `select * from public.admin_reinitialiser_code($1, false, $2)`, [M(30), "Code oublié"]);
const reinitLogs = (await db.query(`select action, motif, role_au_moment, cible_id, commercant_id from public.admin_logs order by created_at desc, id desc limit 1`)).rows;
verifier("réinitialisation : une ligne, avec motif", [await compter(`select count(*)::int n from public.admin_logs`) - logsAvantReinit, reinitLogs[0]],
  [1, { action: "reinitialisation_code", motif: "Code oublié", role_au_moment: "support", cible_id: M(30), commercant_id: M(30) }]);
await comme(db, SUPPORT, `select * from public.admin_reinitialiser_code($1, true, $2)`, [M(30), "Numéro réattribué"]);
verifier("libération : une ligne, avec motif", (await db.query(`select action, motif from public.admin_logs order by created_at desc, id desc limit 1`)).rows[0], { action: "liberation_numero", motif: "Numéro réattribué" });
verifier("admin_reinitialiser_code : rôle anon refusé (3 arguments)", await enAnon(`select * from public.admin_reinitialiser_code('${M(30)}', false, 'Code oublié')`), "42501");

// Comptes de l'équipe : jamais suspendus depuis l'écran boutiques, jamais listés.
const etatDe = async (id) => (await db.query(`select actif from public.commercants where id = $1`, [id])).rows[0]?.actif;
await db.exec(`insert into public.commercants (id, nom_commerce) values ('${ANCIEN}', 'Fiche super admin'), ('${SUPPORT}', 'Fiche support') on conflict (id) do nothing`);
const avantEquipe = [await etatDe(ANCIEN), await etatDe(SUPPORT)];
verifier("équipe : support ne suspend pas un super admin", await tenter(SUPPORT, `select public.admin_definir_actif('${ANCIEN}', false, 'Motif valable')`), "42501");
verifier("équipe : support ne se suspend pas lui-même", await tenter(SUPPORT, `select public.admin_definir_actif('${SUPPORT}', false, 'Motif valable')`), "42501");
verifier("équipe : super admin ne se suspend pas lui-même", await tenter(ANCIEN, `select public.admin_definir_actif('${ANCIEN}', false, 'Motif valable')`), "42501");
await comme(db, ANCIEN, `select public.definir_role_equipe('${SUPPORT2}', 'support', false)`);
verifier("équipe : fiche d'un membre désactivé présente", await etatDe(SUPPORT2), true);
verifier("équipe : membre désactivé non suspendable non plus", await tenter(SUPPORT, `select public.admin_definir_actif('${SUPPORT2}', false, 'Motif valable')`), "42501");
verifier("équipe : fiches des membres intactes", [await etatDe(ANCIEN), await etatDe(SUPPORT)], avantEquipe);
await definirActif(SUPPORT, M(40), false, "Boutique fermée");
verifier("équipe : une vraie boutique reste suspendable par le support", await etatDe(M(40)), false);
const idsEquipe = (await db.query(`select user_id from public.equipe_admin`)).rows.map((r) => r.user_id);
const tousIds = [];
for (let d = 0; d < attendu.tous + 100; d += 100) tousIds.push(...(await boutiques(SUPPORT, null, "tous", 100, d)).map((r) => r.id));
verifier("admin_boutiques : aucun membre de l'équipe", tousIds.filter((i) => idsEquipe.includes(i)), []);
verifier("admin_boutiques : nb_total = vraies boutiques", [tousIds.length, Number((await boutiques(SUPPORT, null, "tous", 1, 0))[0].nb_total)],
  [await compter(`select count(*)::int n from public.commercants where id not in (select user_id from public.equipe_admin)`), await compter(`select count(*)::int n from public.commercants where id not in (select user_id from public.equipe_admin)`)]);
verifier("admin_boutiques : recherche d'une fiche de membre, 0 ligne", (await boutiques(SUPPORT, "Fiche super admin", "tous", 10, 0)).length, 0);
verifier("admin_noms_boutiques : aucun membre (null)", (await comme(db, SUPPORT, `select id from public.admin_noms_boutiques(null)`)).filter((r) => idsEquipe.includes(r.id)).length, 0);
verifier("admin_noms_boutiques : aucun membre (par id)", (await comme(db, SUPPORT, `select id from public.admin_noms_boutiques($1)`, [[ANCIEN, SUPPORT, M(1)]])).map((r) => r.id), [M(1)]);

// Plus aucune branche d'équipe dans les policies de commercants.
verifier("commercants : policies propriétaire seul", (await db.query(`select policyname, coalesce(qual, '') || coalesce(with_check, '') q from pg_policies where tablename = 'commercants' and policyname in ('commercants_select', 'commercants_update')`)).rows.filter((r) => /a_permission|is_admin/.test(r.q)).length, 0);

// --- Revue finale (20261226160000) ---
const nbJournal = async () => (await db.query(`select count(*)::int n from public.admin_logs`)).rows[0].n;
const dernierLog = async () => (await db.query(`select action, cible_type, cible_id, commercant_id, resultat, role_au_moment, admin_id, detail, motif from public.admin_logs order by created_at desc, id desc limit 1`)).rows[0];

// T3-M3 : plus aucune policy ne s'appuie sur is_admin() (vrai pour tout membre, Analyste compris).
verifier("T3-M3 : aucune policy n'utilise is_admin", (await db.query(`select schemaname, tablename, policyname from pg_policies where qual ~ 'is_admin' or with_check ~ 'is_admin'`)).rows, []);

// C1 : table commerciale présente seulement en production (mouvements_stock),
// reproduite ici avec la policy de production, puis convertie.
verifier("C1 : proteger_table_commerciale non exécutable (super admin)", await tenter(ANCIEN, `select public.proteger_table_commerciale('public.ventes')`), "42501");
verifier("C1 : proteger_table_commerciale non exécutable (rôle anon)", await enAnon(`select public.proteger_table_commerciale('public.ventes')`), "42501");
await db.exec(`
  create table public.mouvements_stock (
    id uuid primary key default gen_random_uuid(),
    commercant_id uuid not null default auth.uid() references public.commercants (id) on delete cascade,
    quantite integer not null,
    prix_achat numeric
  );
  alter table public.mouvements_stock enable row level security;
  create policy "mouvements_stock_select" on public.mouvements_stock
    for select to authenticated
    using (commercant_id = (select auth.uid()) or public.is_admin());
  create policy "mouvements_stock_insert" on public.mouvements_stock
    for insert to authenticated
    with check (commercant_id = (select auth.uid()));
  -- Branche d'écriture admin hypothétique : doit disparaître.
  create policy "mouvements_stock_update" on public.mouvements_stock
    for update to authenticated
    using (commercant_id = (select auth.uid()) or public.is_admin())
    with check (commercant_id = (select auth.uid()) or public.is_admin());
  grant select, insert, update on public.mouvements_stock to authenticated;
  insert into public.mouvements_stock (commercant_id, quantite, prix_achat) values ('${M(1)}', 5, 1000), ('${M(2)}', 3, 2000);
`);
verifier("C1 : faille reproduite, l'analyste lit tous les mouvements", await nb(ANALYSTE, "mouvements_stock"), 2);
const insertAvant = (await db.query(`select with_check from pg_policies where policyname = 'mouvements_stock_insert'`)).rows[0].with_check;
await db.query(`select public.proteger_table_commerciale('public.mouvements_stock')`);
verifier("C1 : plus d'is_admin sur la table", (await db.query(`select policyname from pg_policies where tablename = 'mouvements_stock' and (qual ~ 'is_admin' or with_check ~ 'is_admin')`)).rows, []);
verifier("C1 : lecture par acces_valide", (await db.query(`select qual ~ 'acces_valide\\(commercant_id\\)' and qual ~ 'auth\\.uid' ok from pg_policies where policyname = 'mouvements_stock_select'`)).rows[0].ok, true);
verifier("C1 : policies conservées (noms, commandes)", (await db.query(`select policyname, cmd from pg_policies where tablename = 'mouvements_stock' order by policyname`)).rows,
  [{ policyname: "mouvements_stock_insert", cmd: "INSERT" }, { policyname: "mouvements_stock_select", cmd: "SELECT" }, { policyname: "mouvements_stock_update", cmd: "UPDATE" }]);
verifier("C1 : policy d'insert intacte", (await db.query(`select with_check from pg_policies where policyname = 'mouvements_stock_insert'`)).rows[0].with_check, insertAvant);
verifier("C1 : analyste ne lit plus rien", await nb(ANALYSTE, "mouvements_stock"), 0);
verifier("C1 : support sans autorisation ne lit rien", await nb(SUPPORT, "mouvements_stock"), 0);
await ouvrir(ANCIEN, M(2), "Contrôle du stock");
verifier("C1 : super admin autorisé sur M2 ne lit que M2", (await comme(db, ANCIEN, `select commercant_id from public.mouvements_stock`)).map((r) => r.commercant_id), [M(2)]);
verifier("C1 : super admin autorisé n'écrit pas (0 ligne)", await touchees(ANCIEN, `update public.mouvements_stock set quantite = 99 returning id`), 0);
verifier("C1 : propriétaire lit ses mouvements", await nb(M(1), "mouvements_stock"), 1);
verifier("C1 : propriétaire modifie ses mouvements", await touchees(M(1), `update public.mouvements_stock set quantite = 6 returning id`), 1);
verifier("C1 : sans commercant_id, refus", await (async () => { try { await db.query(`select public.proteger_table_commerciale('public.parametres_plateforme')`); return "ok"; } catch (e) { return e.code; } })(), "42703");
await db.exec(`drop table public.mouvements_stock`);

// C2 : aucun compte de l'équipe n'est pris en main depuis l'écran boutiques.
await db.query(`select public.definir_code($1, '77 111 00 01', '4829')`, [ANCIEN]);
await db.query(`select public.definir_code($1, '77 111 00 02', '4829')`, [SUPPORT2]);
await db.query(`select public.definir_code($1, '77 111 00 03', '4829')`, [M(31)]);
const codeDe = async (id) => (await db.query(`select code_hash h from public.codes_acces where user_id = $1`, [id])).rows[0]?.h;
const hashSA = await codeDe(ANCIEN);
const logsAvantC2 = await nbJournal();
const reinitSql = (id, liberer, motif = "Motif valable") => `select * from public.admin_reinitialiser_code('${id}', ${liberer}, '${motif}')`;
verifier("C2 : support ne réinitialise pas le code d'un super admin", await tenter(SUPPORT, reinitSql(ANCIEN, false)), "42501");
verifier("C2 : support ne libère pas le numéro d'un super admin", await tenter(SUPPORT, reinitSql(ANCIEN, true)), "42501");
verifier("C2 : super admin ne réinitialise pas son propre code", await tenter(ANCIEN, reinitSql(ANCIEN, false)), "42501");
verifier("C2 : membre désactivé protégé aussi", await tenter(SUPPORT, reinitSql(SUPPORT2, false)), "42501");
verifier("C2 : code du super admin intact, rien journalisé", [await codeDe(ANCIEN) === hashSA, await nbJournal() - logsAvantC2], [true, 0]);
verifier("C2 : fiche d'un compte de l'équipe, 0 ligne", (await comme(db, SUPPORT, `select id from public.admin_fiche_boutique($1)`, [ANCIEN])).length, 0);
verifier("C2 : fiche de son propre compte, 0 ligne", (await comme(db, SUPPORT, `select id from public.admin_fiche_boutique($1)`, [SUPPORT])).length, 0);
verifier("C2 : accès aux données d'un compte de l'équipe refusé", await tenter(SUPPORT, `select public.ouvrir_acces_boutique('${ANCIEN}', 'Réclamation client')`), "P0002");
const [reinitOk] = await comme(db, SUPPORT, reinitSql(M(31), false));
verifier("C2 : une vraie boutique se réinitialise toujours", /^\d{4}$/.test(reinitOk.code), true);

// I4 : motif obligatoire en SQL pour la réinitialisation et la libération.
for (const [nom, motif] of [["absent", null], ["espaces", "        "], ["trop court", "a b c"], ["trop long", "x".repeat(501)]]) {
  const arg = motif === null ? "null" : `'${motif}'`;
  verifier(`I4 : réinitialisation, motif ${nom} refusé`, await tenter(SUPPORT, `select * from public.admin_reinitialiser_code('${M(31)}', false, ${arg})`), "22023");
  verifier(`I4 : libération, motif ${nom} refusé`, await tenter(SUPPORT, `select * from public.admin_reinitialiser_code('${M(31)}', true, ${arg})`), "22023");
}
verifier("I4 : sans 3e argument refusé", await tenter(SUPPORT, `select * from public.admin_reinitialiser_code('${M(31)}', false)`), "22023");
verifier("I4 : numéro toujours lié", (await db.query(`select count(*)::int n from public.codes_acces where user_id = '${M(31)}'`)).rows[0].n, 1);

// M1 : même règle de motif partout (5 caractères hors espaces, 500 au plus).
verifier("M1 : motif_valide 500 caractères", (await comme(db, SUPPORT, `select public.motif_valide($1) v`, ["x".repeat(500)]))[0].v, true);
verifier("M1 : motif_valide 501 caractères", (await comme(db, SUPPORT, `select public.motif_valide($1) v`, ["x".repeat(501)]))[0].v, false);
verifier("M1 : ouverture, 4 caractères hors espaces refusé", await tenter(SUPPORT, `select public.ouvrir_acces_boutique('${M(3)}', 'a b c d')`), "22023");
verifier("M1 : ouverture, motif trop long refusé", await tenter(SUPPORT, `select public.ouvrir_acces_boutique('${M(3)}', '${"x".repeat(501)}')`), "22023");
verifier("M1 : suspension, motif trop long refusé", await tenter(SUPPORT, `select public.admin_definir_actif('${M(3)}', false, '${"x".repeat(501)}')`), "22023");
verifier("M1 : ouverture avec un motif valable", await tenter(SUPPORT, `select public.ouvrir_acces_boutique('${M(3)}', 'Réclamation client')`), "ok");

// M2 : journaliser_admin contrôle le résultat et borne les textes.
verifier("M2 : résultat null refusé", await tenter(SUPPORT, `select public.journaliser_admin('a', 'x', null, null)`), "22023");
await comme(db, SUPPORT, `select public.journaliser_admin('a', 'x', null, 'refus', $1, $2)`, ["d".repeat(600), "m".repeat(600)]);
const longs = await dernierLog();
verifier("M2 : détail et motif bornés à 500", [longs.detail.length, longs.motif.length], [500, 500]);

// I1 : un refus sur une boutique inconnue ou sans cible est journalisé quand même.
const logsAvantI1 = await nbJournal();
verifier("I1 : refus sur une boutique inconnue journalisé", await tenter(SUPPORT, `select public.journaliser_admin('refus_permission', 'boutique', '${U(97)}', 'refus', 'boutiques.suspendre')`), "ok");
const refusInconnue = await dernierLog();
verifier("I1 : boutique inconnue : cible gardée, commercant_id null", [refusInconnue.cible_id, refusInconnue.commercant_id], [U(97), null]);
await comme(db, SUPPORT, `select public.journaliser_admin('refus_permission', 'plateforme', null, 'refus', 'equipe.gerer cible=maintenance')`);
verifier("I1 : refus du support sur la maintenance : exactement une ligne", [await nbJournal() - logsAvantI1 - 1, (await dernierLog()).resultat, (await dernierLog()).cible_id], [1, "refus", null]);
await comme(db, SUPPORT, `select public.journaliser_admin('x', 'boutique', '${M(4)}', 'refus')`);
verifier("I1 : boutique existante : commercant_id posé", (await dernierLog()).commercant_id, M(4));

// I2 : un changement de rôle est journalisé par la base, une seule fois.
const logsAvantI2 = await nbJournal();
await comme(db, ANCIEN, `select public.definir_role_equipe('${SA2}', 'super_admin', true)`);
const logRole = await dernierLog();
verifier("I2 : changement de rôle : une ligne", [await nbJournal() - logsAvantI2, { ...logRole, detail: undefined, motif: undefined }],
  [1, { action: "definir_role_equipe", cible_type: "equipe", cible_id: SA2, commercant_id: null, resultat: "succes", role_au_moment: "super_admin", admin_id: ANCIEN }]);
verifier("I2 : détail = rôle et actif, sans e-mail", logRole.detail, "role=super_admin actif=true");
await comme(db, SA2, `select public.definir_role_equipe('${SA2}', 'super_admin', false)`);
verifier("I2 : un super admin qui se désactive est journalisé (rôle d'avant)", [(await dernierLog()).role_au_moment, (await dernierLog()).detail, (await role(SA2))], ["super_admin", "role=super_admin actif=false", null]);
const logsAvantRefusRole = await nbJournal();
verifier("I2 : dernier super admin : refus", await tenter(ANCIEN, `select public.definir_role_equipe('${ANCIEN}', 'support', true)`), "P0001");
verifier("I2 : refus de la base : rien journalisé par la fonction", await nbJournal() - logsAvantRefusRole, 0);

// --- Tableau de bord v2 : admin_kpis étendu, comptes de l'équipe exclus ---
// Base neuve : chiffres maîtrisés (aucune activité héritée des sections précédentes).
const kb = await ouvrirBase(process.argv[2], {
  avant: {
    "20261226100000": async (d) => {
      await d.exec(`
        insert into auth.users (id, email) select id, 'k' || right(id::text, 2) || '@test'
          from (values ('${ANCIEN}'::uuid), ('${SUPPORT}'), ('${ANALYSTE}'), ('${COMMERCANT}')) v(id);
        update public.profiles set role = 'admin' where id = '${ANCIEN}';
      `);
    },
  },
});
await comme(kb, ANCIEN, `select public.definir_role_equipe('${SUPPORT}', 'support', true)`);
await comme(kb, ANCIEN, `select public.definir_role_equipe('${ANALYSTE}', 'analyste', true)`);
const tenterK = async (uid, sql) => { try { await comme(kb, uid, sql); return "ok"; } catch (e) { return e.code ?? e.message; } };
const anonK = async (sql) => {
  await kb.exec(`set role anon; select set_config('test.uid', '', false);`);
  try { await kb.query(sql); return "ok"; } catch (e) { return e.code ?? e.message; } finally { await kb.exec(`reset role;`); }
};
const kpis = async (uid = ANALYSTE) => (await comme(kb, uid, `select public.admin_kpis() k`))[0].k;
const MOIS_PRECEDENT = `date_trunc('month', now()) - interval '20 days'`;

// Fiches des membres : toutes créées aujourd'hui, jamais de vente ; le support
// a de l'activité le mois dernier et ce mois-ci ; l'analyste est « suspendu ».
await kb.exec(`
  insert into public.commercants (id, nom_commerce)
    values ('${ANCIEN}', 'Fiche SA'), ('${SUPPORT}', 'Fiche support'), ('${ANALYSTE}', 'Fiche analyste')
    on conflict (id) do nothing;
  update public.commercants set actif = false where id = '${ANALYSTE}';
  delete from public.commercants where id = '${COMMERCANT}';
  insert into public.ventes (commercant_id, description, prix_unitaire, montant_total, created_at)
    values ('${SUPPORT}', 'vs1', 1, 1, ${MOIS_PRECEDENT}), ('${SUPPORT}', 'vs2', 1, 1, now());
`);
verifier("kpis v2 : fiches des membres présentes", (await kb.query(`select count(*)::int n from public.commercants`)).rows[0].n, 3);
const k0 = await kpis();
verifier("kpis v2 : base sans boutique, tout à zéro malgré les fiches des membres",
  [k0.total_commercants, k0.commercants_actifs, k0.nouveaux_inscrits_7j, k0.inactifs_14j, k0.actives_14j, k0.jamais_vendu, k0.suspendus, k0.nouveaux_30j],
  [0, 0, 0, 0, 0, 0, 0, 0]);
verifier("retention null quand personne le mois dernier (membre actif le mois dernier ignoré)", k0.retention, null);
verifier("kpis v2 : inscriptions par jour sans les membres", k0.inscriptions_par_jour.reduce((s, j) => s + j.count, 0), 0);
const c0 = (await comme(kb, ANALYSTE, `select public.admin_activite_compteurs() c`))[0].c;
verifier("admin_activite_compteurs : membres exclus", c0, { total: 0, actifs: 0, inactifs: 0, jamais_vendu: 0 });
verifier("admin_activite_commercants : membres exclus", (await comme(kb, SUPPORT, `select id from public.admin_activite_commercants('tous', null, 100, 0)`)).length, 0);

// Sept boutiques :
//   S1, S2 : vente le mois dernier et ce mois-ci ; S3 : dépense le mois dernier
//   et vente ce mois-ci ; S4 : mouvement de caisse le mois dernier seulement ;
//   S5 : inscrite il y a 10 jours, vente ce mois-ci seulement ;
//   S6 : inscrite il y a 40 jours, rien, suspendue ; S7 : inscrite il y a 5 jours, rien.
const S = (i) => `40000000-0000-0000-0000-${String(i).padStart(12, "0")}`;
await kb.exec(`
  insert into auth.users (id, email) select ('40000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 's' || i || '@test' from generate_series(1, 7) i;
  insert into public.commercants (id, nom_commerce) select id, 'x' from auth.users where email like 's%@test' on conflict (id) do nothing;
  update public.commercants c set nom_commerce = 'Boutique ' || right(c.id::text, 1),
    created_at = now() - case right(c.id::text, 1) when '5' then interval '10 days' when '6' then interval '40 days' when '7' then interval '5 days' else interval '60 days' end,
    actif = right(c.id::text, 1) <> '6'
  where c.id::text like '40000000-%';
  insert into public.ventes (commercant_id, description, prix_unitaire, montant_total, created_at) values
    ('${S(1)}', 'a', 1, 1, ${MOIS_PRECEDENT}), ('${S(1)}', 'b', 1, 1, now()),
    ('${S(2)}', 'a', 1, 1, ${MOIS_PRECEDENT}), ('${S(2)}', 'b', 1, 1, now()),
    ('${S(3)}', 'b', 1, 1, now()),
    ('${S(5)}', 'b', 1, 1, now());
  insert into public.depenses (commercant_id, libelle, montant, created_at) values ('${S(3)}', 'loyer', 1, ${MOIS_PRECEDENT});
  insert into public.caisse (commercant_id, type_mouvement, montant, created_at) values ('${S(4)}', 'entree', 1, ${MOIS_PRECEDENT});
`);
const k1 = await kpis();
verifier("anciens champs inchangés (hors membres)",
  [k1.total_commercants, k1.commercants_actifs, k1.nouveaux_inscrits_7j, k1.inactifs_14j, k1.inscriptions_par_jour.length, k1.inscriptions_par_jour.reduce((s, j) => s + j.count, 0)],
  [7, 6, 1, 2, 30, 2]);
verifier("anciens champs : ca_cumule_mois toujours présent", typeof Number(k1.ca_cumule_mois), "number");
verifier("jamais_vendu compte les inscrits sans aucune vente (S4 : caisse seule, S6, S7)", k1.jamais_vendu, 3);
verifier("suspendus compte actif=false", k1.suspendus, 1);
verifier("nouveaux_30j", k1.nouveaux_30j, 2);
verifier("actives_14j : compte actif et activité sur 14 jours", k1.actives_14j, 5);
verifier("retention : 3 boutiques encore actives sur 4 actives le mois dernier", k1.retention, 0.75);
verifier("kpis v2 : clés exactes", Object.keys(k1).sort(),
  ["actives_14j", "ca_cumule_mois", "commercants_actifs", "inactifs_14j", "inscriptions_par_jour", "jamais_vendu", "nouveaux_30j", "nouveaux_inscrits_7j", "retention", "suspendus", "total_commercants"]);
const c1 = (await comme(kb, ANALYSTE, `select public.admin_activite_compteurs() c`))[0].c;
verifier("admin_activite_compteurs : boutiques seulement", c1, { total: 7, actifs: 5, inactifs: 2, jamais_vendu: 3 });
const ids1 = (await comme(kb, SUPPORT, `select id from public.admin_activite_commercants('tous', null, 100, 0)`)).map((r) => r.id);
verifier("admin_activite_commercants : 7 boutiques, aucun membre", [ids1.length, ids1.some((i) => [ANCIEN, SUPPORT, ANALYSTE].includes(i))], [7, false]);

// Un membre de plus (avec sa fiche) ne change aucun chiffre.
const NOUVEAU = U(20);
await kb.exec(`
  insert into auth.users (id, email) values ('${NOUVEAU}', 'nouveau@test');
  insert into public.commercants (id, nom_commerce) values ('${NOUVEAU}', 'Fiche nouveau') on conflict (id) do nothing;
`);
const k1bis = await kpis();
verifier("jeu de test : la fiche du futur membre compte avant son ajout", [k1bis.total_commercants, k1bis.jamais_vendu], [8, 4]);
await comme(kb, ANCIEN, `select public.definir_role_equipe('${NOUVEAU}', 'support', true)`);
verifier("ajout d'un membre : kpis identiques", await kpis(), k1);
verifier("ajout d'un membre : compteurs identiques", (await comme(kb, ANALYSTE, `select public.admin_activite_compteurs() c`))[0].c, c1);
await comme(kb, ANCIEN, `select public.definir_role_equipe('${NOUVEAU}', 'support', false)`);
verifier("membre désactivé : toujours exclu", await kpis(), k1);

// Rétention arrondie à 4 décimales : S1, S2, S3 actives le mois dernier, S3 plus ce mois-ci.
await kb.exec(`delete from public.ventes where commercant_id = '${S(3)}'; insert into public.ventes (commercant_id, description, prix_unitaire, montant_total, created_at) values ('${S(3)}', 'a', 1, 1, ${MOIS_PRECEDENT});`);
await kb.exec(`delete from public.depenses where commercant_id = '${S(3)}'; delete from public.caisse where commercant_id = '${S(4)}'`);
verifier("retention : 2 sur 3, arrondie", (await kpis()).retention, 0.6667);

// Droits : tableau_bord.voir.
for (const [nom, uid] of [["analyste", ANALYSTE], ["support", SUPPORT], ["super admin", ANCIEN]]) {
  verifier(`admin_kpis v2 : ${nom} autorisé`, await tenterK(uid, `select public.admin_kpis()`), "ok");
}
verifier("admin_kpis v2 : commerçant refusé", await tenterK(S(1), `select public.admin_kpis()`), "42501");
verifier("admin_kpis v2 : uid vide refusé", await tenterK(null, `select public.admin_kpis()`), "42501");
verifier("admin_kpis v2 : rôle anon refusé", await anonK(`select public.admin_kpis()`), "42501");
verifier("admin_kpis v2 : membre désactivé refusé", await tenterK(NOUVEAU, `select public.admin_kpis()`), "42501");

// Dernières inscriptions : noms des boutiques, donc boutiques.voir.
const dernieres = await comme(kb, SUPPORT, `select * from public.admin_dernieres_inscriptions(3)`);
verifier("dernières inscriptions : colonnes", Object.keys(dernieres[0]), ["id", "nom_commerce", "cree_le"]);
verifier("dernières inscriptions : les plus récentes d'abord, sans membre", dernieres.map((r) => r.id), [S(7), S(5), S(6)]);
await kb.exec(`
  insert into auth.users (id, email) select ('41000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 't' || i || '@test' from generate_series(1, 25) i;
  insert into public.commercants (id, nom_commerce) select id, 'y' from auth.users where email like 't%@test' on conflict (id) do nothing;
`);
verifier("dernières inscriptions : limite plafonnée à 20", (await comme(kb, ANCIEN, `select count(*)::int n from public.admin_dernieres_inscriptions(5000)`))[0].n, 20);
verifier("dernières inscriptions : limite nulle = 10", (await comme(kb, ANCIEN, `select count(*)::int n from public.admin_dernieres_inscriptions(null)`))[0].n, 10);
verifier("dernières inscriptions : limite négative = 1", (await comme(kb, ANCIEN, `select count(*)::int n from public.admin_dernieres_inscriptions(-5)`))[0].n, 1);
verifier("dernières inscriptions : analyste refusé", await tenterK(ANALYSTE, `select * from public.admin_dernieres_inscriptions(5)`), "42501");
verifier("dernières inscriptions : commerçant refusé", await tenterK(S(1), `select * from public.admin_dernieres_inscriptions(5)`), "42501");
verifier("dernières inscriptions : uid vide refusé", await tenterK(null, `select * from public.admin_dernieres_inscriptions(5)`), "42501");
verifier("dernières inscriptions : rôle anon refusé", await anonK(`select * from public.admin_dernieres_inscriptions(5)`), "42501");

// Le détail du journal ne contient jamais le nom de la boutique (le nom se résout à l'affichage).
{
  const nom = (await db.query(`select nom_commerce from public.commercants where id = $1`, [M(30)])).rows[0].nom_commerce;
  const lignes = (await db.query(
    `select action, detail from public.admin_logs where cible_id = $1 and action in ('reinitialisation_code', 'liberation_numero') order by action`,
    [M(30)])).rows;
  verifier("journal : réinitialisation et libération présentes", lignes.map((l) => l.action), ["liberation_numero", "reinitialisation_code"]);
  verifier("journal : aucun détail ne contient le nom de la boutique", lignes.filter((l) => (l.detail ?? "").includes(nom)).length, 0);
}

terminer();
