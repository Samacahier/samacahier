import { test } from "node:test";
import assert from "node:assert/strict";
import { charger } from "./charger.mjs";

const f = await charger("src/lib/documents/format.ts");

test("montant sans espace fine, date et validité", () => {
  assert.equal(f.montant(12500), "12 500 FCFA");
  assert.equal(f.dateFr("2026-12-30"), "30/12/2026");
  assert.equal(f.finValidite("2026-12-30", 15), "2027-01-14");
});

test("paiement d'une facture : suit la vente et le crédit", () => {
  assert.equal(f.paiementFacture(1000, { statut: "paye", montant_encaisse: 1000 }, null).libelle, "Payée");
  assert.deepEqual(f.paiementFacture(1000, { statut: "credit", montant_encaisse: 0 }, { montant: 1000, montant_rembourse: 400, statut: "en_cours" }), { libelle: "Payée en partie", encaisse: 400, reste: 600 });
  assert.equal(f.paiementFacture(1000, { statut: "impaye", montant_encaisse: 0 }, null).libelle, "Non payée");
  assert.equal(f.paiementFacture(1000, null, null), null);
});

test("vente à crédit remboursée : son crédit dit où elle en est", () => {
  const vente = { statut: "credit", montant_total: 1000, montant_encaisse: 200 };
  const credit = (montant_rembourse) => ({ montant: 1000, montant_rembourse, statut: montant_rembourse >= 1000 ? "soldee" : "en_cours" });
  assert.deepEqual(f.etatVente({ ...vente, creances: credit(600) }), { statut: "credit", encaisse: 600, reste: 400 });
  assert.deepEqual(f.etatVente({ ...vente, creances: [credit(1000)] }), { statut: "paye", encaisse: 1000, reste: 0 });
  // Vente tout juste créée : le crédit n'est pas encore lu.
  assert.deepEqual(f.etatVente(vente), { statut: "credit", encaisse: 200, reste: 800 });
});
