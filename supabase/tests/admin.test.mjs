// Équipe admin : rôles, permissions, protection du dernier super admin.
import { ouvrirBase, comme, verifier, terminer } from "./base-test.mjs";

const U = (n) => `20000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const ANCIEN = U(1), SA2 = U(2), SUPPORT = U(3), ANALYSTE = U(4), COMMERCANT = U(5);

const db = await ouvrirBase(process.argv[2], {
  avant: {
    "20261226100000": async (d) => {
      await d.exec(`
        insert into auth.users (id, email) select id, 'u' || right(id::text, 2) || '@test'
          from (values ('${ANCIEN}'::uuid), ('${SA2}'), ('${SUPPORT}'), ('${ANALYSTE}'), ('${COMMERCANT}')) v(id);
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

terminer();
