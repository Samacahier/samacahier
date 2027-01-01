import { test } from "node:test";
import assert from "node:assert/strict";
import { charger } from "./charger.mjs";

const f = await charger("src/lib/caisse/flux.ts");
const m = (extra) => ({ type_mouvement: "entree", montant: 1000, motif: null, date_mouvement: "2026-12-10T10:00:00+00:00", vente_id: null, depense_id: null, mode_paiement: null, ...extra });

test("moyen : enregistré, puis vente ou dépense, puis libellé, sinon inconnu", () => {
  assert.equal(f.modeDe(m({ vente_id: "v", ventes: { mode_paiement: "mobile_money" } })), "mobile_money");
  assert.equal(f.modeDe(m({ motif: "Remboursement Awa — Wave" })), "mobile_money");
  assert.equal(f.modeDe(m({ motif: "Remboursement Awa — Espèces" })), "especes");
  assert.equal(f.modeDe(m({ motif: "Cadeau — Wave" })), "inconnu");
});

test("catégorie", () => {
  assert.equal(f.categorieDe(m({ depense_id: "d", depenses: { categorie: "Loyer" } })), "Loyer");
  assert.equal(f.categorieDe(m({ motif: "Apport personnel — tontine" })), "Apport personnel");
  assert.equal(f.categorieDe(m({ type_mouvement: "sortie", motif: "divers" })), "Autre sortie");
});

test("un transfert déplace le solde sans compter dans les totaux", () => {
  const liste = [m({ mode_paiement: "mobile_money" }), ...f.lignesDeTransfert(600, "mobile_money", "especes").map(m)];
  assert.deepEqual(f.soldesParMode(liste, 500), { especes: 1100, mobile_money: 400, virement: 0, cheque: 0, autre: 0, inconnu: 0 });
  assert.deepEqual(f.totaux(liste), { entrees: 1000, sorties: 0 });
});

test("filtres", () => {
  const liste = [m({ mode_paiement: "especes" }), m({ date_mouvement: "2026-11-01" }), m({ motif: "Apport personnel" })];
  const tout = { debut: "2026-12-01", fin: "2026-12-10", categorie: "", mode: "" };
  assert.equal(f.filtrer(liste, tout).length, 2);
  assert.equal(f.filtrer(liste, { ...tout, mode: "especes" }).length, 1);
  assert.equal(f.filtrer(liste, { ...tout, categorie: "Apport personnel" }).length, 1);
});

test("un moyen ajouté garde son nom et son solde", async () => {
  const f = await (await import("./charger.mjs")).charger("src/lib/caisse/flux.ts");
  const m = { type_mouvement: "entree", montant: 500, motif: null, date_mouvement: "2026-12-30", vente_id: null, depense_id: null, mode_paiement: "Wave" };
  assert.equal(f.modeDe(m), "Wave");
  assert.equal(f.libelleMode("Wave"), "Wave");
  assert.equal(f.libelleMode("especes"), "Espèces");
  assert.equal(f.soldesParMode([m], 100).Wave, 500);
  assert.equal(f.soldesParMode([m], 100).especes, 100);
});
