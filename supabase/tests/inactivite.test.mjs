// Durée d'inactivité réglable et nom du commerçant dans le suivi d'activité.
import { ouvrirBase, comme, verifier, terminer } from "./base-test.mjs";

const U = (n) => `70000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const SA = U(1), SUPPORT = U(2), BOUTIQUE = U(3);

const db = await ouvrirBase(process.argv[2], {
  avant: {
    "20261226100000": async (d) => {
      await d.exec(`
        insert into auth.users (id, email)
          values ('${SA}', 'sa@test'), ('${SUPPORT}', 's@test'), ('${BOUTIQUE}', 'b@test');
        update public.profiles set role = 'admin' where id = '${SA}';
      `);
    },
  },
});

await comme(db, SA, `select public.definir_role_equipe('${SUPPORT}', 'support', true)`);
await db.exec(`
  update public.profiles set nom = 'Awa Diop' where id = '${BOUTIQUE}';
  update public.commercants set created_at = now() - interval '10 days' where id = '${BOUTIQUE}';
`);

const tenter = async (uid, sql) => {
  try { await comme(db, uid, sql); return "ok"; } catch (e) { return e.code ?? e.message; }
};
const inactifs = async () =>
  Number((await comme(db, SA, `select public.admin_activite_compteurs() r`))[0].r.inactifs);
const ligne = async (filtre, q = "null") =>
  (await comme(db, SA, `select * from public.admin_activite_commercants('${filtre}', ${q})`));

verifier("14 jours par défaut : inscrit depuis 10 jours = actif", await inactifs(), 0);
verifier("un support ne change pas la durée", await tenter(SUPPORT, `select public.admin_definir_inactivite(7)`), "42501");
verifier("durée nulle refusée", await tenter(SA, `select public.admin_definir_inactivite(0)`), "22023");
verifier("le super admin la change", await tenter(SA, `select public.admin_definir_inactivite(7)`), "ok");
verifier("compteurs : devenu inactif", await inactifs(), 1);
verifier("liste filtrée", (await ligne("inactifs")).length, 1);
verifier("boutiques : même règle", (await comme(db, SA, `select * from public.admin_boutiques(null, 'inactive_14j')`)).length, 1);
verifier("vue d'ensemble : même règle", Number((await comme(db, SA, `select public.admin_kpis() r`))[0].r.inactifs_14j), 1);
verifier("changement journalisé",
  (await db.query(`select detail from public.admin_logs where action = 'reglage_inactivite'`)).rows[0]?.detail,
  "Inactivité après 7 jours");
verifier("nom du commerçant", (await ligne("tous"))[0].nom_commercant, "Awa Diop");
verifier("recherche par nom", (await ligne("tous", "'awa'")).length, 1);

await terminer();
