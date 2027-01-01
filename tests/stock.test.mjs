import { test } from "node:test";
import assert from "node:assert/strict";
import { charger } from "./charger.mjs";

const { etatStock, historique } = await charger("src/lib/stocks/etat.ts");
const etat = (quantite, seuil_alerte) => etatStock({ quantite, seuil_alerte });

test("états du stock, comme sur le mobile", () => {
  assert.deepEqual([etat(10, 2), etat(2, 2), etat(0, 2), etat(-1, 0), etat(0, 0)], ["ok", "bas", "rupture", "rupture", "rupture"]);
});

test("historique : ventes et mouvements mêlés, le plus récent d'abord", () => {
  const h = historique(
    [{ id: "m", type: "reception", quantite: 20, prix_achat: null, observation: null, fournisseur: "Diallo", created_at: "2026-12-29T10:00:00Z" }],
    [
      { id: "v1", quantite: 2, date_vente: "2026-12-30", created_at: "2026-12-30T08:00:00Z", code_vente: "VTE1" },
      { id: "v0", quantite: 1, date_vente: "2026-12-28", created_at: "2026-12-30T09:00:00Z", code_vente: "VTE0" },
    ],
  );
  assert.deepEqual(h.map((e) => [e.id, e.quantite, e.detail]), [["v1", -2, "VTE1"], ["m", 20, "Diallo"], ["v0", -1, "VTE0"]]);
});

test("historique : quantité de départ, seulement quand elle est connue", () => {
  const depart = (quantite_initiale) => ({ id: "p", quantite_initiale, created_at: "2026-12-01T08:00:00Z" });
  assert.deepEqual(historique([], [], depart(12)).map((e) => [e.libelle, e.quantite, e.date]), [["Quantité de départ", 12, "2026-12-01"]]);
  assert.equal(historique([], [], depart(null)).length + historique([], [], depart(0)).length, 0);
});
