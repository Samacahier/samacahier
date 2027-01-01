// Panier : enregistrer_vente() et supprimer_vente(), sous les RLS d'un commerçant.
import { ouvrirBase, comme, verifier, terminer } from "./base-test.mjs";

const db = await ouvrirBase(process.argv[2]);
const A = "10000000-0000-0000-0000-000000000001";
const B = "10000000-0000-0000-0000-000000000002";
const CLIENT = "20000000-0000-0000-0000-000000000001";
const RIZ = "30000000-0000-0000-0000-000000000001";
const HUILE = "30000000-0000-0000-0000-000000000002";

await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@test'), ('${B}', 'b@test');`);
await db.exec(`
  insert into public.commercants (id, nom_commerce) values ('${A}', 'A'), ('${B}', 'B') on conflict do nothing;
  insert into public.clients (id, commercant_id, nom) values ('${CLIENT}', '${A}', 'Awa');
  insert into public.stocks (id, commercant_id, nom_article, quantite, prix_vente) values
    ('${RIZ}', '${A}', 'Riz', 10, 500), ('${HUILE}', '${A}', 'Huile', 10, 1000);
`);

const riz = (quantite) => ({ produit_id: RIZ, description: "Riz", quantite, prix_unitaire: 500 });
const huile = (quantite) => ({ produit_id: HUILE, description: "Huile", quantite, prix_unitaire: 1000 });
const entete = (extra = {}) => ({ statut: "paye", mode_paiement: "especes", date_vente: "2026-12-30", remise: 0, ...extra });

const enregistrer = async (v, lignes, id = null, uid = A) =>
  (await comme(db, uid, `select * from public.enregistrer_vente($1::jsonb, $2::jsonb, $3::uuid)`, [
    JSON.stringify(v), JSON.stringify(lignes), id,
  ]))[0];
const refus = async (promesse) => promesse.then(() => "accepté", (e) => e.message);
const un = async (sql) => (await db.query(sql)).rows[0];
const stock = async () => [
  Number((await un(`select quantite from stocks where id='${RIZ}'`)).quantite),
  Number((await un(`select quantite from stocks where id='${HUILE}'`)).quantite),
];
const creance = async (id) => {
  const c = await un(`select montant, montant_rembourse, statut from creances where vente_id='${id}'`);
  return c && [Number(c.montant), Number(c.montant_rembourse), c.statut];
};
const caisse = async (id) => Number((await un(`select coalesce(sum(montant),0) s from caisse where vente_id='${id}'`)).s);
const nbLignes = async (id) => (await un(`select count(*)::int n from vente_lignes where vente_id='${id}'`)).n;

// Panier de deux produits, avec remise.
const v = await enregistrer(entete({ remise: 200 }), [riz(2), huile(1)]);
verifier("total = sous-total - remise", Number(v.montant_total), 1800);
verifier("résumé comme le mobile", [v.description, Number(v.quantite), v.produit_id], ["Riz ×2, Huile", 1, null]);
verifier("deux lignes", await nbLignes(v.id), 2);
verifier("stock déduit", await stock(), [8, 9]);
verifier("caisse", await caisse(v.id), 1800);
verifier("pas de créance", await creance(v.id), undefined);

// Modification : lignes, stock et caisse suivent.
await enregistrer(entete(), [riz(1)], v.id);
verifier("stock rendu puis déduit", await stock(), [9, 10]);
verifier("une ligne", await nbLignes(v.id), 1);
verifier("caisse mise à jour", await caisse(v.id), 500);
const apres = await un(`select produit_id, prix_unitaire from ventes where id='${v.id}'`);
verifier("une seule ligne : en-tête = ligne", [apres.produit_id, Number(apres.prix_unitaire)], [RIZ, 500]);

// Suppression.
await comme(db, A, `select public.supprimer_vente('${v.id}')`);
verifier("stock rendu à la suppression", await stock(), [10, 10]);
verifier("caisse supprimée", await caisse(v.id), 0);

// Crédit avec remboursement partiel puis modification.
const c = await enregistrer(entete({ statut: "credit", client_id: CLIENT, montant_encaisse: 200 }), [huile(2)]);
verifier("créance", await creance(c.id), [2000, 200, "en_cours"]);
verifier("caisse = acompte", await caisse(c.id), 200);
await db.exec(`update creances set montant_rembourse = 700 where vente_id = '${c.id}'`);
const credit = entete({ statut: "credit", client_id: CLIENT, montant_encaisse: 200 });
await enregistrer(credit, [huile(3)], c.id);
verifier("remboursement conservé", await creance(c.id), [3000, 700, "en_cours"]);
verifier("caisse inchangée", await caisse(c.id), 200);
verifier("statut verrouillé", await refus(enregistrer(entete({ client_id: CLIENT }), [huile(3)], c.id)),
  "Cette vente a déjà des remboursements : gardez le même client et le même statut.");
verifier("total trop bas refusé", await refus(enregistrer(credit, [riz(1)], c.id)),
  "Le total ne peut pas être inférieur à ce que le client a déjà payé.");

// Vente faite par l'ancien formulaire : pas de ligne.
await db.exec(`insert into ventes (id, commercant_id, description, quantite, prix_unitaire, montant_total, produit_id)
  values ('40000000-0000-0000-0000-000000000001', '${A}', 'Riz', 3, 500, 1500, '${RIZ}')`);
const avant = await stock();
await comme(db, A, `select public.supprimer_vente('40000000-0000-0000-0000-000000000001')`);
verifier("ancienne vente : stock rendu", (await stock())[0], avant[0] + 3);

// Refus : rien ne doit être écrit.
const nb = async () => (await un(`select count(*)::int n from ventes`)).n;
const n0 = await nb();
const s0 = await stock();
verifier("panier vide", await refus(enregistrer(entete(), [])), "Ajoutez au moins un produit.");
verifier("quantité nulle", await refus(enregistrer(entete(), [riz(0)])), "La quantité doit être supérieure à 0.");
verifier("remise trop grande", await refus(enregistrer(entete({ remise: 600 }), [riz(1)])), "La remise dépasse le sous-total.");
verifier("crédit sans client", await refus(enregistrer(entete({ statut: "credit" }), [riz(1)])),
  "Choisissez un client pour une vente à crédit ou impayée.");
verifier("produit d'une autre boutique", (await refus(enregistrer(entete(), [riz(1)], null, B))) !== "accepté", true);
verifier("vente d'une autre boutique", await refus(enregistrer(entete(), [riz(1)], c.id, B)), "Vente introuvable.");
verifier("rien d'écrit", [await nb(), ...(await stock())], [n0, ...s0]);

terminer();
