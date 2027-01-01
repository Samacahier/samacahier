import { test } from "node:test";
import assert from "node:assert/strict";
import { charger } from "./charger.mjs";

const i = await charger("src/lib/rapports/indicateurs.ts");

test("périodes : la semaine commence le lundi", () => {
  // 2026-12-30 est un mercredi.
  assert.equal(i.periode("semaine", "2026-12-30").debut, "2026-12-28");
  assert.equal(i.periode(undefined, "2026-12-30").debut, "2026-12-01");
  assert.deepEqual(i.periode("jour", "2026-12-30"), { cle: "jour", debut: "2026-12-30", fin: "2026-12-30" });
  assert.equal(i.periode("mois", "2026-12-30", "2026-01-01", "2026-01-31").cle, "dates");
});

const m = (montant, extra) => ({ type_mouvement: "entree", type_poche: "caisse", montant, motif: null, vente_id: null, date_mouvement: "2026-12-10T12:00:00+00:00", ...extra });
const caisse = [
  m(1000, { vente_id: "v" }),
  m(500, { motif: "Remboursement Awa — Espèces" }),
  m(9000, { motif: "Apport" }),
  m(200, { type_mouvement: "sortie" }),
  m(300, { vente_id: "w", date_mouvement: "2027-01-02T00:00:00+00:00" }),
];

test("encaissé : ventes et remboursements, pas les apports", () => {
  assert.equal(i.encaisse(caisse, "2026-12-01", "2026-12-31"), 1500);
});

test("caisse à la fin de la période, solde initial compris", () => {
  assert.equal(i.soldeCaisse(caisse, 100, "2026-12-31"), 10400);
});

test("la marchandise n'est pas retirée une seconde fois", () => {
  assert.equal(i.chargesExploitation([{ montant: 100, categorie: "Loyer" }, { montant: 900, categorie: "marchandise " }]), 100);
});

test("ventes par jour, puis par mois sur une longue période", () => {
  const v = (date_vente, montant_total) => ({ date_vente, montant_total });
  assert.deepEqual(i.ventesDansLeTemps([v("2026-12-02", 1), v("2026-12-01", 2), v("2026-12-02", 3)]), [{ libelle: "01/12", montant: 2 }, { libelle: "02/12", montant: 4 }]);
  assert.deepEqual(i.ventesDansLeTemps([v("2026-01-01", 1), v("2026-12-01", 2)]).map((b) => b.libelle), ["01/2026", "12/2026"]);
});

test("apports et retraits personnels de la période", () => {
  const m = (type_mouvement, motif, montant, jour = "2026-12-15") => ({ type_mouvement, type_poche: "caisse", montant, motif, vente_id: null, date_mouvement: jour });
  const liste = [m("entree", "Apport personnel — don", 500), m("sortie", "Retrait personnel", 200), m("sortie", "Retrait personnel", 900, "2026-11-30"), m("entree", "Autre entrée", 100)];
  assert.deepEqual(i.mouvementsPersonnels(liste, "2026-12-01", "2026-12-31"), { apports: 500, retraits: 200 });
});
