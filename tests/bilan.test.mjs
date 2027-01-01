import { test } from "node:test";
import assert from "node:assert/strict";
import { charger } from "./charger.mjs";

const b = await charger("src/lib/cloture/bilan.ts", {
  "@/lib/caisse/flux": "src/lib/caisse/flux.ts",
  "@/lib/rapports/indicateurs": "src/lib/rapports/indicateurs.ts",
});

const m = (jour, montant, extra) => ({ type_mouvement: "entree", type_poche: "caisse", montant, motif: null, vente_id: null, depense_id: null, mode_paiement: "especes", date_mouvement: `${jour}T10:00:00+00:00`, ...extra });
const mouvements = [
  m("2026-12-28", 1000, { vente_id: "v" }),
  m("2026-12-29", 500, { vente_id: "w" }),
  m("2026-12-30", 2000, { vente_id: "x" }),
  m("2026-12-30", 700, { type_mouvement: "sortie" }),
  m("2026-12-30", 900, { vente_id: "y", mode_paiement: "mobile_money" }),
  m("2026-12-30", 50, { mode_paiement: null }),
];

test("récapitulatif du jour", () => {
  const r = b.bilanDuJour("2026-12-30", [{ montant_total: 5000, montant_encaisse: 2000, statut: "credit" }, { montant_total: 2900, montant_encaisse: 2900, statut: "paye" }], [{ montant: 700 }], [{ montant: 3000 }], mouvements, 100);
  assert.deepEqual([r.nombreVentes, r.totalVentes, r.encaisse, r.aCredit, r.depenses, r.entrees, r.sorties, r.soldeCaisse], [2, 7900, 2900, 3000, 700, 2950, 700, 3850]);
  assert.deepEqual(r.creditsDuJour, { nombre: 1, montant: 3000 });
});

test("premier comptage : le solde en espèces", () => {
  const a = b.especesAttendues("2026-12-30", mouvements, 100, null);
  assert.deepEqual([a.fond, a.entrees, a.sorties, a.attendu, a.sansMoyen], [1600, 2000, 700, 2900, 50]);
});

test("ensuite : dernier comptage et espèces depuis, jours sautés compris", () => {
  const a = b.especesAttendues("2026-12-30", mouvements, 100, { jour: "2026-12-28", compte: 1000 });
  assert.deepEqual([a.fond, a.entrees, a.attendu], [1000, 2500, 2800]);
});

test("comptage et écart", () => {
  assert.equal(b.totalCompte({ 1000: 2, 500: 1, 5: -3 }, 75), 2575);
  assert.equal(b.messageEcart(100, 100).juste, true);
  assert.match(b.messageEcart(100, 300).texte, /Il manque 200/);
});
