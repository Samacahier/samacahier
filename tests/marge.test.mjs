import { test } from "node:test";
import assert from "node:assert/strict";
import { charger } from "./charger.mjs";

const { calculerMarge } = await charger("src/lib/rapports/marge.ts");

const achats = new Map([["r", 300], ["s", null]]);
const ligne = (produit_id, quantite, prix_unitaire) => ({ produit_id, quantite, prix_unitaire });

test("la marge garde le prix d'achat du jour de la vente", () => {
  const vente = { produit_id: "r", quantite: 1, prix_unitaire: 500, remise: 0, vente_lignes: [], couts_ventes: { cout_unitaire: 300 } };
  assert.equal(calculerMarge([vente], new Map([["r", 450]])).marge, 200);
});

test("panier : chaque ligne compte, la remise est répartie", () => {
  const vente = { ...ligne(null, 1, 900), remise: 100, vente_lignes: [ligne("r", 1, 500), ligne(null, 1, 500)] };
  assert.equal(calculerMarge([vente], achats).marge, 150);
});

test("vente sans lignes : l'en-tête compte", () => {
  assert.equal(calculerMarge([{ ...ligne("r", 2, 500), remise: 0, vente_lignes: [] }], achats).marge, 400);
});

test("sans prix d'achat, pas de marge", () => {
  assert.equal(calculerMarge([{ ...ligne("s", 1, 500), remise: 0, vente_lignes: [] }], achats).marge, 0);
});
