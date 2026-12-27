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

terminer();
