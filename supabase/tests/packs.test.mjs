// Packs : composition, sortie et retour du stock, sous les RLS du commerçant.
import { ouvrirBase, comme, verifier, terminer } from "./base-test.mjs";

const db = await ouvrirBase(process.argv[2]);
const A = "10000000-0000-0000-0000-000000000001";
const B = "10000000-0000-0000-0000-000000000002";
const P = "70000000-0000-0000-0000-000000000001";
const Q = "70000000-0000-0000-0000-000000000002";

await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@test'), ('${B}', 'b@test');`);
await db.exec(`
  insert into public.commercants (id, nom_commerce) values ('${A}', 'A'), ('${B}', 'B') on conflict do nothing;
  insert into public.stocks (id, commercant_id, nom_article, quantite) values ('${P}', '${A}', 'Brume', 10), ('${Q}', '${A}', 'Huile', 10);
`);

const appel = (sql, params = [], uid = A) => comme(db, uid, sql, params).then((r) => r[0] ?? "ok", (e) => e.message);
const pack = (composants, id = null, uid = A) =>
  appel(`select id from public.enregistrer_pack($1, $2, $3)`, [JSON.stringify({ nom: "Beauté", prix: 5000 }), JSON.stringify(composants), id], uid);
const stocks = async () => (await db.query(`select quantite from stocks where id in ('${P}','${Q}') order by id`)).rows.map((r) => Number(r.quantite));
const vendre = (lignes, id = null) =>
  appel(`select id, description, produit_id, montant_total::int from public.enregistrer_vente($1, $2, $3)`, [JSON.stringify({ statut: "paye" }), JSON.stringify(lignes), id]);
const lignesDe = async (v) => (await db.query(`select id, pack_id, composants, quantite::int from vente_lignes where vente_id='${v}'`)).rows;

const deux = [{ produit_id: P, quantite: 1 }, { produit_id: Q, quantite: 2 }];
verifier("un seul produit refusé", await pack([{ produit_id: P, quantite: 1 }]), "Un pack contient au moins deux produits.");
verifier("produit d'un autre refusé", /row-level security/.test(await pack(deux, null, B)), true);
const { id } = await pack(deux);
verifier("pack d'un autre invisible", await appel(`select id from public.packs`, [], B), "ok");

const ligne = { pack_id: id, produit_id: null, description: "Beauté", quantite: 2, prix_unitaire: 5000 };
const v = await vendre([ligne]);
verifier("vente du pack", [v.description, v.montant_total], ["Beauté", 10000]);
verifier("composants sortis du stock", await stocks(), [8, 6]);
const [l] = await lignesDe(v.id);
verifier("composition gardée", l.composants.map((c) => c.quantite).sort(), [1, 2]);

await pack([{ produit_id: P, quantite: 5 }, { produit_id: Q, quantite: 5 }], id);
await vendre([{ ...ligne, id: l.id, quantite: 1 }], v.id);
verifier("modification : l'ancienne composition reste", await stocks(), [9, 8]);
await appel(`delete from public.packs where id = $1`, [id]);
await vendre([{ ...ligne, pack_id: null, id: l.id, quantite: 3 }], v.id);
verifier("pack supprimé : la vente reste modifiable", await stocks(), [7, 4]);
await appel(`select public.supprimer_vente($1)`, [v.id]);
verifier("suppression : stock rendu", await stocks(), [10, 10]);
verifier("pack supprimé refusé à la vente", await vendre([ligne]), "Ce pack n'existe plus : retirez-le du panier.");

const { id: p2 } = await pack(deux);
await appel(`update public.packs set actif = false where id = $1`, [p2]);
verifier("pack désactivé refusé", await vendre([{ ...ligne, pack_id: p2 }]), "Ce pack est désactivé.");
await appel(`update public.packs set actif = true where id = $1`, [p2]);
await appel(`delete from public.stocks where id = $1`, [Q]);
verifier("produit supprimé : pack désactivé", (await db.query(`select actif from packs where id='${p2}'`)).rows[0].actif, false);
verifier("pack incomplet non réactivable", await appel(`update public.packs set actif = true where id = $1`, [p2]), "Ce pack a perdu un produit : modifiez sa composition avant de l'activer.");

await db.exec(`delete from auth.users where id = '${A}'`);
verifier("compte supprimé avec ses packs", (await db.query(`select count(*)::int n from packs`)).rows[0].n, 0);

terminer();
