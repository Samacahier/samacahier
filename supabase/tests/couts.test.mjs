// Coût noté le jour de la vente, et caché à qui n'a pas les rapports.
import { ouvrirBase, comme, verifier, terminer } from "./base-test.mjs";

const db = await ouvrirBase(process.argv[2]);
const A = "10000000-0000-0000-0000-000000000001";
const B = "10000000-0000-0000-0000-000000000002";
const P = "70000000-0000-0000-0000-000000000001";

await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@test'), ('${B}', 'b@test');`);
await db.exec(`
  insert into public.commercants (id, nom_commerce) values ('${A}', 'A'), ('${B}', 'B') on conflict do nothing;
  insert into public.stocks (id, commercant_id, nom_article, quantite, prix_achat) values ('${P}', '${A}', 'Riz', 10, 300);
`);
await comme(db, A, `select public.enregistrer_vente($1, $2, null)`, [
  JSON.stringify({ statut: "paye" }),
  JSON.stringify([{ produit_id: P, description: "Riz", quantite: 2, prix_unitaire: 500 }]),
]);
await db.exec(`update public.stocks set prix_achat = 450 where id = '${P}'`);

const couts = async (uid) => (await comme(db, uid, `select cout_unitaire::int c from public.couts_ventes where vente_ligne_id is not null`)).map((r) => r.c);
verifier("coût du jour de la vente gardé", await couts(A), [300]);
verifier("coût invisible pour une autre boutique", await couts(B), []);

terminer();
