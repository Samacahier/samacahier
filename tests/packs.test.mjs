import { test } from "node:test";
import assert from "node:assert/strict";
import { charger } from "./charger.mjs";

const p = await charger("src/lib/ventes/panier.ts");
const { calculerMarge } = await charger("src/lib/rapports/marge.ts");

const pack = { id: "k", nom: "Beauté", prix: 5000, actif: true, composants: [{ produit_id: "a", nom: "Brume", quantite: 1 }, { produit_id: "b", nom: "Huile", quantite: 2 }] };
const produits = [{ id: "a", nom_article: "Brume", quantite: 10 }, { id: "b", nom_article: "Huile", quantite: 5 }];

test("ajouter deux fois le même pack : une seule ligne", () => {
  const lignes = p.ajouterPack(p.ajouterPack([], pack), pack);
  assert.equal(lignes.length, 1);
  assert.equal(lignes[0].quantite, 2);
  assert.equal(p.sousTotal(lignes), 10000);
});

test("stock : le produit le plus limitant compte, et le pack consomme ses composants", () => {
  assert.equal(p.packsPossibles(pack, produits), 2);
  const trois = [{ ...p.ajouterPack([], pack)[0], quantite: 3 }];
  assert.deepEqual(p.depassements(trois, produits), ["Huile"]);
});

test("marge d'un pack : coût des composants, inconnue si un prix d'achat manque", () => {
  const vente = { produit_id: null, quantite: 1, prix_unitaire: 5000, remise: 0, vente_lignes: p.ajouterPack([], pack) };
  assert.equal(calculerMarge([vente], new Map([["a", 1000], ["b", 500]])).marge, 3000);
  assert.equal(calculerMarge([vente], new Map([["a", 1000], ["b", null]])).sansPrix, 1);
});
