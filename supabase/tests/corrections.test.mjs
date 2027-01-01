// Vente hors stock refusable, et crédit soldé seulement quand il est payé.
import { ouvrirBase, comme, verifier, terminer } from "./base-test.mjs";

const db = await ouvrirBase(process.argv[2]);
const A = "10000000-0000-0000-0000-000000000001";
const RIZ = "30000000-0000-0000-0000-000000000001";

await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@test');`);
await db.exec(`
  insert into public.commercants (id, nom_commerce) values ('${A}', 'A') on conflict do nothing;
  insert into public.stocks (id, commercant_id, nom_article, quantite, prix_vente) values ('${RIZ}', '${A}', 'Riz', 3, 500);
`);

const refus = (promesse) => promesse.then(() => "accepté", (e) => e.message);
const vendre = (quantite) =>
  refus(comme(db, A, `select public.enregistrer_vente($1::jsonb, $2::jsonb)`, [
    JSON.stringify({ statut: "paye", mode_paiement: "especes", date_vente: "2026-12-30", remise: 0 }),
    JSON.stringify([{ produit_id: RIZ, description: "Riz", quantite, prix_unitaire: 500 }]),
  ]));
const riz = async () => Number((await db.query(`select quantite from stocks where id='${RIZ}'`)).rows[0].quantite);
const nbVentes = async () => (await db.query(`select count(*)::int n from ventes`)).rows[0].n;

await comme(db, A, `update public.commercants set vente_hors_stock = true where id = '${A}'`);
verifier("hors stock autorisé si le commerçant le choisit", await vendre(4), "accepté");
await db.exec(`update stocks set quantite = 3 where id='${RIZ}'`);
await comme(db, A, `update public.commercants set vente_hors_stock = false where id = '${A}'`);
const avant = await nbVentes();
verifier("hors stock refusé", await vendre(4), "Stock insuffisant : Riz (il en reste 3).");
verifier("rien d'écrit", [await nbVentes(), await riz()], [avant, 3]);
verifier("tout le stock se vend", await vendre(3), "accepté");
verifier("fonction sans contrôle fermée", (await refus(comme(db, A, `select public.enregistrer_vente_sans_controle('{}', '[]')`))).includes("permission denied"), true);

const inserer = (montantRembourse, statut) =>
  refus(comme(db, A, `insert into public.creances (commercant_id, client_nom, montant, montant_rembourse, statut) values ($1, 'Awa', 5000, $2, $3)`, [A, montantRembourse, statut]));
const REFUS = "Encaissez le reste avant de solder ce crédit.";
verifier("créé soldé sans argent", await inserer(0, "soldee"), REFUS);
verifier("créé en cours", await inserer(0, "en_cours"), "accepté");
verifier("soldé à la main", await refus(comme(db, A, `update public.creances set statut = 'soldee'`)), REFUS);
verifier("soldé avec l'argent (téléphone)", await refus(comme(db, A, `update public.creances set montant_rembourse = 5000, statut = 'soldee'`)), "accepté");

const delai = (jours) => refus(comme(db, A, `update public.commercants set delai_alerte_jours = $1 where id = $2`, [jours, A]));
verifier("délai d'alerte réglable", await delai(7), "accepté");
verifier("délai nul refusé", (await delai(0)) !== "accepté", true);

const journal = async () => (await db.query(`select action, detail from journal_boutique order by id`)).rows.map((l) => `${l.action} | ${l.detail}`);
await db.exec(`insert into creances (commercant_id, client_nom, montant) values ('${A}', 'Modou', 5000); delete from journal_boutique`);
await comme(db, A, `update public.creances set montant = 6000 where statut <> 'soldee'`);
await comme(db, A, `update public.stocks set prix_vente = 600 where id = '${RIZ}'`);
await comme(db, A, `delete from public.creances where statut <> 'soldee'`);
verifier("journal des corrections", (await journal()).map((l) => l.split(" | ")[0]), ["Crédit modifié", "Prix modifié", "Crédit supprimé"]);
verifier("journal : détail du prix", (await journal()).find((l) => l.startsWith("Prix")), "Prix modifié | Riz · vente 500 → 600");

verifier("quantité de départ notée", Number((await db.query(`select quantite_initiale q from stocks where id='${RIZ}'`)).rows[0].q), 3);

const depenser = (d, id = null) => refus(comme(db, A, `select public.enregistrer_depense($1::jsonb, $2::uuid)`, [JSON.stringify(d), id]));
const loyer = { libelle: "Loyer", categorie: "Loyer", montant: 1000, date_depense: "2026-12-30", source: "caisse", mode_paiement: "especes" };
const sorties = async () => (await db.query(`select montant, type_poche from caisse where depense_id is not null`)).rows.map((r) => [Number(r.montant), r.type_poche]);
verifier("dépense et sortie", await depenser(loyer), "accepté");
const idDepense = (await db.query(`select id from depenses`)).rows[0].id;
verifier("modifiée ensemble", await depenser({ ...loyer, montant: 700, source: "poche" }, idDepense), "accepté");
verifier("une seule sortie", await sorties(), [[700, "poche"]]);
await db.exec(`alter table caisse add constraint test_refus check (montant < 5000)`);
verifier("caisse refusée : rien d'écrit", [(await depenser({ ...loyer, montant: 9000 })) !== "accepté", (await db.query(`select count(*)::int n from depenses`)).rows[0].n], [true, 1]);
await db.exec(`alter table caisse drop constraint test_refus`);

const moyens = (liste) => refus(comme(db, A, `update public.commercants set moyens_paiement = $1 where id = $2`, [liste, A]));
verifier("chèque activable", await moyens(["especes", "cheque"]), "accepté");
verifier("espèces obligatoires", (await moyens(["cheque"])) !== "accepté", true);
await db.exec(`insert into creances (id, commercant_id, client_nom, montant) values ('60000000-0000-0000-0000-000000000009', '${A}', 'Fatou', 100)`);
verifier("encaissement par chèque", await refus(comme(db, A, `select public.encaisser_creance('60000000-0000-0000-0000-000000000009', 100, 'cheque')`)), "accepté");

terminer();
