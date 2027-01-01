// Prix d'achat caché au vendeur, hors stock refusé par défaut, moyens ajoutés.
import { ouvrirBase, comme, verifier, terminer } from "./base-test.mjs";

const db = await ouvrirBase(process.argv[2]);
const A = "10000000-0000-0000-0000-000000000001";
const VENDEUR = "10000000-0000-0000-0000-000000000002";
const MAGASINIER = "10000000-0000-0000-0000-000000000003";
const RIZ = "30000000-0000-0000-0000-000000000001";

await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@test'), ('${VENDEUR}', 'v@employe.sama-cahier.com'), ('${MAGASINIER}', 'm@employe.sama-cahier.com');`);
await db.exec(`
  insert into public.commercants (id, nom_commerce) values ('${A}', 'A') on conflict do nothing;
  insert into public.stocks (id, commercant_id, nom_article, quantite, prix_vente, prix_achat) values ('${RIZ}', '${A}', 'Riz', 3, 500, 350);
  insert into public.profiles (id, nom) values ('${VENDEUR}', 'V'), ('${MAGASINIER}', 'M') on conflict do nothing;
  insert into public.equipe_boutique (user_id, commercant_id, nom, telephone, droits) values
    ('${VENDEUR}', '${A}', 'V', '1', '{}'), ('${MAGASINIER}', '${A}', 'M', '2', '{stock}');
`);

const lire = async (qui, table) => (await comme(db, qui, `select prix_achat from public.${table}`)).map((r) => r.prix_achat === null ? null : Number(r.prix_achat));
verifier("vendeur : la table des produits est fermée", await lire(VENDEUR, "stocks"), []);
verifier("vendeur : la vue donne le produit sans prix d'achat", await lire(VENDEUR, "produits_boutique"), [null]);
verifier("droit stock : prix d'achat visible", await lire(MAGASINIER, "produits_boutique"), [350]);
verifier("propriétaire : table lisible comme avant", await lire(A, "stocks"), [350]);

const refus = (promesse) => promesse.then(() => "accepté", (e) => e.message);
verifier("la vue n'est pas modifiable", (await refus(comme(db, VENDEUR, `update public.produits_boutique set quantite = 0`))).includes("permission denied"), true);

const vendre = (qui, quantite, mode = "especes") =>
  refus(comme(db, qui, `select public.enregistrer_vente($1::jsonb, $2::jsonb)`, [
    JSON.stringify({ statut: "paye", mode_paiement: mode, date_vente: "2026-12-30", remise: 0 }),
    JSON.stringify([{ produit_id: RIZ, description: "Riz", quantite, prix_unitaire: 500 }]),
  ]));
verifier("hors stock refusé sans autorisation", await vendre(A, 4), "Stock insuffisant : Riz (il en reste 3).");
verifier("le vendeur vend toujours", await vendre(VENDEUR, 1), "accepté");

await comme(db, A, `update public.commercants set moyens_paiement = '{especes,Wave}' where id = '${A}'`);
verifier("vente avec un moyen ajouté", await vendre(A, 1, "Wave"), "accepté");
verifier("espèces reste obligatoire", (await refus(comme(db, A, `update public.commercants set moyens_paiement = '{Wave}' where id = '${A}'`))).includes("check"), true);

await db.exec(`
  insert into public.clients (id, commercant_id, nom) values ('40000000-0000-0000-0000-000000000001', '${A}', 'Fatou');
  insert into public.creances (id, commercant_id, client_id, client_nom, montant) values ('50000000-0000-0000-0000-000000000001', '${A}', '40000000-0000-0000-0000-000000000001', 'Fatou', 1000);
`);
const encaisser = (mode) => refus(comme(db, A, `select public.encaisser_creance('50000000-0000-0000-0000-000000000001', 100, '${mode}')`));
verifier("remboursement avec un moyen ajouté", await encaisser("Wave"), "accepté");
verifier("moyen non déclaré refusé", await encaisser("Inconnu"), "Moyen de paiement inconnu.");

terminer();
