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
verifier("résultat invalide refusé", await tenter(SUPPORT, `select public.journaliser_admin('a', 'x', null, 'peut-etre')`), "23514");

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
verifier("support lit commercants", (await comme(db, SUPPORT, `select count(*)::int n from public.commercants where id in ('${BOUT_A}', '${BOUT_B}')`))[0].n, 2);
verifier("support lit les profils", (await comme(db, SUPPORT, `select count(*)::int n from public.profiles where id in ('${BOUT_A}', '${BOUT_B}')`))[0].n, 2);
verifier("commerçant ne lit que sa fiche", (await comme(db, BOUT_A, `select id from public.commercants`)).map((r) => r.id), [BOUT_A]);
verifier("support suspend une boutique", await touchees(SUPPORT, `update public.commercants set actif = false where id = '${BOUT_B}' returning id`), 1);
verifier("analyste ne suspend pas", await touchees(ANALYSTE, `update public.commercants set actif = true where id = '${BOUT_B}' returning id`), 0);
verifier("commerçant ne se réactive pas", await tenter(BOUT_B, `update public.commercants set actif = true where id = '${BOUT_B}'`), "42501");
verifier("analyste ne supprime pas de boutique", await touchees(ANALYSTE, `delete from public.commercants where id = '${BOUT_B}' returning id`), 0);
verifier("support ne modifie pas le profil d'un commerçant", await touchees(SUPPORT, `update public.profiles set nom = 'x' where id = '${BOUT_A}' returning id`), 0);
verifier("analyste ne se donne pas le rôle admin", await tenter(ANALYSTE, `update public.profiles set role = 'admin' where id = '${ANALYSTE}'`), "42501");

// Fiche d'une autre boutique : l'équipe ne change que « actif ».
verifier("support réactive une boutique", await touchees(SUPPORT, `update public.commercants set actif = true where id = '${BOUT_B}' returning id`), 1);
verifier("super admin change actif", await touchees(ANCIEN, `update public.commercants set actif = false where id = '${BOUT_B}' returning id`), 1);
const ficheB = async () => (await db.query(`select to_jsonb(c) j from public.commercants c where id = '${BOUT_B}'`)).rows[0].j;
const ficheBAvant = await ficheB();
for (const [col, val] of [["solde_initial_caisse", "999999"], ["solde_initial_poche", "999999"], ["telephone", "'770000000'"], ["telephone_pro", "'770000000'"], ["nom_commerce", "'Piratée'"]]) {
  verifier(`support ne modifie pas ${col}`, await tenter(SUPPORT, `update public.commercants set ${col} = ${val} where id = '${BOUT_B}'`), "42501");
}
verifier("super admin ne modifie pas un solde", await tenter(ANCIEN, `update public.commercants set solde_initial_caisse = 1, actif = true where id = '${BOUT_B}'`), "42501");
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

// Plateforme entière : tableau_bord.voir (analyste compris).
for (const [nom, uid] of [["analyste", ANALYSTE], ["support", SUPPORT], ["super admin", ANCIEN]]) {
  const [{ k }] = await comme(db, uid, `select public.admin_kpis() k`);
  verifier(`${nom} : admin_kpis, mêmes chiffres que la base`, [k.total_commercants, Number(k.ca_cumule_mois)], [nbBoutiques, caMoisReel]);
  const mois = await comme(db, uid, `select ca from public.admin_ca_par_mois(6)`);
  verifier(`${nom} : admin_ca_par_mois, mois en cours`, Number(mois[5].ca), caMoisReel);
  const [{ c }] = await comme(db, uid, `select public.admin_activite_compteurs() c`);
  verifier(`${nom} : admin_activite_compteurs total`, c.total, nbBoutiques);
}

// Fonctions admin : refus précis pour qui n'a pas la permission.
const APPELS = {
  admin_kpis: `select public.admin_kpis()`,
  admin_ca_par_mois: `select * from public.admin_ca_par_mois(6)`,
  admin_activite_compteurs: `select public.admin_activite_compteurs()`,
  admin_activite_commercants: `select * from public.admin_activite_commercants()`,
  admin_ca_par_commercant: `select * from public.admin_ca_par_commercant(${PERIODE})`,
  admin_commercants_liste: `select * from public.admin_commercants_liste()`,
  admin_reinitialiser_code: `select * from public.admin_reinitialiser_code('${BOUT_A}', false)`,
  admin_liberer_numero: `select * from public.admin_reinitialiser_code('${BOUT_A}', true)`,
};
const RESERVES_BOUTIQUES = ["admin_activite_commercants", "admin_ca_par_commercant", "admin_commercants_liste", "admin_reinitialiser_code", "admin_liberer_numero"];
for (const [nom, sql] of Object.entries(APPELS)) {
  verifier(`${nom} : commerçant refusé`, await tenter(BOUT_A, sql), "42501");
  verifier(`${nom} : anonyme (uid vide) refusé`, await tenter(null, sql), "42501");
  verifier(`${nom} : rôle anon refusé`, await enAnon(sql), "42501");
  if (RESERVES_BOUTIQUES.includes(nom)) verifier(`${nom} : analyste refusé`, await tenter(ANALYSTE, sql), "42501");
}

// Identité et activité par boutique : boutiques.voir.
verifier("support : admin_activite_commercants", (await comme(db, SUPPORT, `select count(*)::int n from public.admin_activite_commercants('tous', null, 10000, 0)`))[0].n, nbBoutiques);

// Montant par boutique : seulement avec une autorisation valide.
const caPar = async (uid) => Object.fromEntries((await comme(db, uid, `select commercant_id, ca, nombre_ventes from public.admin_ca_par_commercant(${PERIODE}) where commercant_id in ('${BOUT_A}', '${BOUT_B}')`))
  .map((r) => [r.commercant_id, [r.ca === null ? null : Number(r.ca), Number(r.nombre_ventes)]]));
verifier("admin_ca_par_commercant : support autorisé sur B seulement", await caPar(SUPPORT), { [BOUT_A]: [null, 1], [BOUT_B]: [200, 1] });
verifier("admin_ca_par_commercant : super admin autorisé sur A seulement", await caPar(ANCIEN), { [BOUT_A]: [100, 1], [BOUT_B]: [null, 1] });
await db.exec(`update public.acces_donnees_boutique set expire_le = now() where admin_id = '${SUPPORT}'`);
verifier("admin_ca_par_commercant : autorisation expirée, montant masqué", await caPar(SUPPORT), { [BOUT_A]: [null, 1], [BOUT_B]: [null, 1] });

// Liste des boutiques : aucune colonne d'argent, la vue qui exposait les soldes a disparu.
verifier("vue admin_commercants_overview supprimée", (await db.query(`select to_regclass('public.admin_commercants_overview') v`)).rows[0].v, null);
const liste = await comme(db, SUPPORT, `select * from public.admin_commercants_liste(null, 'tous', 'recent', 100, 0)`);
verifier("liste : toutes les boutiques", [liste.length, Number(liste[0].total)], [nbBoutiques, nbBoutiques]);
verifier("liste : aucune colonne d'argent", Object.keys(liste[0]).filter((c) => /solde|chiffre|^ca$|montant/.test(c)), []);
verifier("liste : recherche par nom", (await comme(db, SUPPORT, `select nom_commerce from public.admin_commercants_liste('A2', 'tous', 'recent', 10, 0)`)).map((r) => r.nom_commerce), ["A2"]);
verifier("liste : filtre désactivés", (await comme(db, SUPPORT, `select id from public.admin_commercants_liste(null, 'desactives', 'activite', 10, 0)`)).map((r) => r.id), [BOUT_B]);
verifier("liste : % cherché littéralement", (await comme(db, SUPPORT, `select count(*)::int n from public.admin_commercants_liste('%', 'tous', 'recent', 10, 0)`))[0].n, 0);

// Code de l'app : comptes.reinitialiser (le support réussit, l'analyste est refusé plus haut).
await db.query(`select public.definir_code($1, '77 555 44 33', '4829')`, [BOUT_A]);
const [reinit] = await comme(db, SUPPORT, `select code, telephone from public.admin_reinitialiser_code('${BOUT_A}', false)`);
verifier("support réinitialise un code", /^\d{4}$/.test(reinit.code), true);
verifier("support libère un numéro", (await comme(db, SUPPORT, `select code from public.admin_reinitialiser_code('${BOUT_A}', true)`)).length, 1);
verifier("numéro libéré", (await db.query(`select count(*)::int n from public.codes_acces where user_id = '${BOUT_A}'`)).rows[0].n, 0);

// Mode maintenance : equipe.gerer seulement.
const basculer = (uid) => touchees(uid, `update public.parametres_plateforme set maintenance_active = not maintenance_active where id = 1 returning id`);
verifier("maintenance : analyste refusé", await basculer(ANALYSTE), 0);
verifier("maintenance : support refusé", await basculer(SUPPORT), 0);
verifier("maintenance : super admin autorisé", await basculer(ANCIEN), 1);
verifier("maintenance : commerçant refusé", await basculer(BOUT_A), 0);

terminer();
