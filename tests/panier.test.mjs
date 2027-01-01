import { test } from "node:test";
import assert from "node:assert/strict";
import { charger } from "./charger.mjs";

const { ajouterProduit, sousTotal, lignesDeVente, depassements } = await charger("src/lib/ventes/panier.ts");

const riz = { id: "r", nom_article: "Riz", prix_vente: 500, quantite: 3 };

test("toucher deux fois un produit augmente la quantité", () => {
  const panier = ajouterProduit(ajouterProduit([], riz), riz);
  assert.equal(panier.length, 1);
  assert.equal(panier[0].quantite, 2);
  assert.equal(sousTotal(panier), 1000);
});

test("une ligne hors catalogue est vide et à part", () => {
  assert.equal(ajouterProduit(ajouterProduit([], null), null).length, 2);
});

test("une ancienne vente sans lignes garde sa ligne d'en-tête", () => {
  const vente = { produit_id: "r", description: "Riz", quantite: 2, prix_unitaire: 500, vente_lignes: [] };
  assert.deepEqual(lignesDeVente(vente), [{ produit_id: "r", description: "Riz", quantite: 2, prix_unitaire: 500 }]);
});

test("le stock dépassé est signalé, sans compter ce que la vente avait déjà pris", () => {
  const panier = [{ produit_id: "r", description: "Riz", quantite: 4, prix_unitaire: 500 }];
  assert.deepEqual(depassements(panier, [riz]), ["Riz"]);
  assert.deepEqual(depassements(panier, [riz], [{ ...panier[0], quantite: 1 }]), []);
});
