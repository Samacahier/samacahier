// Devis, factures et verrou des ventes facturées, sous les RLS du commerçant.
import { ouvrirBase, comme, verifier, terminer } from "./base-test.mjs";

const db = await ouvrirBase(process.argv[2]);
const A = "10000000-0000-0000-0000-000000000001";
const B = "10000000-0000-0000-0000-000000000002";
const P = "70000000-0000-0000-0000-000000000001";
const AN = new Date().getFullYear();

await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@test'), ('${B}', 'b@test');`);
await db.exec(`
  insert into public.commercants (id, nom_commerce) values ('${A}', 'A'), ('${B}', 'B') on conflict do nothing;
  insert into public.stocks (id, commercant_id, nom_article, quantite) values ('${P}', '${A}', 'Riz', 10);
`);

const lignes = JSON.stringify([{ produit_id: P, description: "Riz", quantite: 2, prix_unitaire: 1000 }]);
const appel = (sql, params = [], uid = A) => comme(db, uid, sql, params).then((r) => r[0] ?? "ok", (e) => e.message);
const devis = (nom = "Awa", uid = A) =>
  appel(`select numero, total::int, id from public.creer_devis($1, $2)`, [JSON.stringify({ client_nom: nom, remise: 500 }), lignes], uid);
const stock = async () => Number((await db.query(`select quantite from stocks where id='${P}'`)).rows[0].quantite);
const n = async (t) => (await db.query(`select count(*)::int n from ${t}`)).rows[0].n;

const d1 = await devis();
verifier("devis numéroté, total avec remise", [d1.numero, d1.total], [`D-${AN}-0001`, 1500]);
verifier("devis : ni stock ni vente", [await stock(), await n("ventes")], [10, 0]);
verifier("numéro suivant", (await devis()).numero, `D-${AN}-0002`);
verifier("numérotation par boutique", (await devis("Modou", B)).numero, `D-${AN}-0001`);
verifier("client obligatoire", await devis(""), "Indiquez le nom du client.");

const convertir = (id, paiement, uid = A) =>
  appel(`select id, numero, total::int, vente_id, client_nom from public.convertir_devis($1, $2)`, [id, JSON.stringify(paiement)], uid);
verifier("devis d'un autre", await convertir(d1.id, { statut: "paye" }, B), "Devis introuvable.");
const f = await convertir(d1.id, { statut: "paye", mode_paiement: "especes" });
verifier("conversion : facture", [f.numero, f.total, f.client_nom], [`F-${AN}-0001`, 1500, "Awa"]);
verifier("conversion : stock, caisse, vente", [await stock(), await n("caisse"), await n("ventes")], [8, 1, 1]);
verifier("pas deux fois", await convertir(d1.id, { statut: "paye" }), "Ce devis a déjà une facture.");
verifier("facturer la même vente redonne la facture", (await appel(`select numero from public.facturer_vente($1)`, [f.vente_id])).numero, `F-${AN}-0001`);

const verrou = "Cette vente a une facture : annulez-la d'abord.";
verifier("vente facturée : suppression refusée", await appel(`select public.supprimer_vente($1)`, [f.vente_id]), verrou);
verifier("vente facturée : modification refusée", await appel(`update public.ventes set montant_total = 1 where id = $1`, [f.vente_id]), verrou);
verifier("vente facturée : ligne ajoutée refusée", await appel(`insert into public.vente_lignes (vente_id, commercant_id, description, quantite, prix_unitaire) values ($1, '${A}', 'x', 1, 1)`, [f.vente_id]), verrou);
verifier(
  "le téléphone peut renvoyer une ligne déjà reçue",
  await appel(`insert into public.vente_lignes (id, vente_id, commercant_id, description, quantite, prix_unitaire) select id, vente_id, commercant_id, description, quantite, prix_unitaire from public.vente_lignes where vente_id = $1 on conflict do nothing`, [f.vente_id]),
  "ok",
);
verifier("une facture ne se supprime pas", (await appel(`delete from public.documents where id = $1`, [f.id]), await n("documents where type='facture'")), 1);
verifier("son montant ne se change pas", String(await appel(`update public.documents set total = 1 where id = $1`, [f.id])).includes("permission denied"), true);

await appel(`update public.documents set annulee = true where id = $1`, [f.id]);
verifier("annulée : la vente se supprime", await appel(`select public.supprimer_vente($1)`, [f.vente_id]), { supprimer_vente: "" });
verifier("la facture annulée reste", [await n("documents where type='facture' and annulee and vente_id is null"), await stock()], [1, 10]);
verifier("numéro jamais réutilisé", (await convertir(d1.id, { statut: "paye" })).numero, `F-${AN}-0002`);
verifier("supprimer un produit facturé reste possible", await appel(`delete from public.stocks where id = $1`, [P]), "ok");

await db.exec(`delete from public.commercants where id = '${A}'`);
verifier("suppression du compte : tout part", [await n("ventes"), await n("documents")], [0, 1]);

terminer();
