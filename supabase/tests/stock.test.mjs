// mouvementer_stock() : stock et historique changent ensemble, sous les RLS du commerçant.
import { ouvrirBase, comme, verifier, terminer } from "./base-test.mjs";

const db = await ouvrirBase(process.argv[2]);
const A = "10000000-0000-0000-0000-000000000001";
const B = "10000000-0000-0000-0000-000000000002";
const RIZ = "30000000-0000-0000-0000-000000000001";
const FOURNISSEUR = "50000000-0000-0000-0000-000000000001";
const AUTRE = "50000000-0000-0000-0000-000000000002";

await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@test'), ('${B}', 'b@test');`);
await db.exec(`
  insert into public.commercants (id, nom_commerce) values ('${A}', 'A'), ('${B}', 'B') on conflict do nothing;
  insert into public.stocks (id, commercant_id, nom_article, quantite, prix_achat) values ('${RIZ}', '${A}', 'Riz', 10, 300);
  insert into public.fournisseurs (id, commercant_id, nom) values ('${FOURNISSEUR}', '${A}', 'Diallo'), ('${AUTRE}', '${B}', 'X');
`);

const bouger = (type, quantite, { prix = null, fournisseur = null, note = null, uid = A } = {}) =>
  comme(db, uid, `select public.mouvementer_stock($1, $2, $3, $4, $5, $6) as q`, [RIZ, type, quantite, prix, fournisseur, note])
    .then((r) => Number(r[0].q), (e) => e.message);
const produit = async () => {
  const p = (await db.query(`select quantite, prix_achat from stocks where id='${RIZ}'`)).rows[0];
  return [Number(p.quantite), Number(p.prix_achat)];
};
const dernier = async () => {
  const m = (await db.query(`select type, quantite, prix_achat, fournisseur_id, observation from mouvements_stock order by created_at desc limit 1`)).rows[0];
  return [m.type, Number(m.quantite), m.prix_achat && Number(m.prix_achat), m.fournisseur_id, m.observation];
};
const nombre = async () => (await db.query(`select count(*)::int n from mouvements_stock`)).rows[0].n;

verifier("réapprovisionnement 10 + 20", await bouger("reception", 20, { prix: 350, fournisseur: FOURNISSEUR, note: " camion " }), 30);
verifier("prix d'achat mis à jour", await produit(), [30, 350]);
verifier("mouvement complet", await dernier(), ["reception", 20, 350, FOURNISSEUR, "camion"]);
verifier("sans prix : l'ancien reste", [await bouger("reception", 1), await produit()], [31, [31, 350]]);
verifier("casse", await bouger("casse", 1), 30);
verifier("casse enregistrée en négatif", await dernier(), ["casse", -1, null, null, null]);
verifier("perte", await bouger("perte", 2), 28);
verifier("recomptage", await bouger("comptage", 25), 25);
verifier("recomptage = écart", await dernier(), ["comptage", -3, null, null, null]);
await db.exec(`update stocks set quantite = 2.5 where id='${RIZ}'`);
verifier("stock à décimales recompté", [await bouger("comptage", 4), await dernier()], [4, ["comptage", 1.5, null, null, null]]);

const n = await nombre();
verifier("déjà compté", await bouger("comptage", 4), "C’est déjà la quantité en stock.");
verifier("quantité nulle", await bouger("reception", 0), "La quantité doit être un nombre entier supérieur à 0.");
verifier("type inconnu", await bouger("vol", 1), "Mouvement inconnu.");
verifier("fournisseur d'un autre", await bouger("reception", 1, { fournisseur: AUTRE }), "Fournisseur introuvable.");
verifier("produit d'un autre", await bouger("reception", 1, { uid: B }), "Produit introuvable.");
verifier("rien d'écrit", [await nombre(), (await produit())[0]], [n, 4]);

terminer();
