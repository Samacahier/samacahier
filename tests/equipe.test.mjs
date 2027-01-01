import { test } from "node:test";
import assert from "node:assert/strict";
import { charger } from "./charger.mjs";

const e = await charger("src/lib/equipe/droits.ts");
const patron = { id: "a", proprietaire: true, droits: [], actif: true };
const vendeur = { ...patron, proprietaire: false };

test("un vendeur n'ouvre ni l'argent, ni les rapports, ni l'équipe", () => {
  for (const chemin of ["/depenses", "/caisse", "/rapports", "/rapports/jour", "/equipe", "/profil", "/stocks/packs", "/fournisseurs"]) {
    assert.equal(e.cheminAutorise(chemin, vendeur), false, chemin);
    assert.equal(e.cheminAutorise(chemin, patron), true, chemin);
  }
  for (const chemin of ["/dashboard", "/ventes", "/stocks", "/clients/x", "/documents", "/parametres"]) {
    assert.equal(e.cheminAutorise(chemin, vendeur), true, chemin);
  }
});

test("la clôture s'ouvre avec le droit d'argent sans les autres rapports ; un accès coupé n'ouvre rien", () => {
  const caissier = { ...vendeur, droits: ["argent"] };
  assert.equal(e.cheminAutorise("/rapports/jour", caissier), true);
  assert.equal(e.cheminAutorise("/rapports/bilan", caissier), false);
  assert.equal(e.peut({ ...caissier, actif: false }, "argent"), false);
});

test("numéro ou e-mail à la connexion", () => {
  assert.equal(e.identifiantConnexion("+221 77 123 45 67"), "771234567@employe.sama-cahier.com");
  assert.equal(e.identifiantConnexion("77-123-45-67"), "771234567@employe.sama-cahier.com");
  assert.equal(e.identifiantConnexion(" awa@exemple.sn "), "awa@exemple.sn");
  assert.equal(e.numeroNormalise("12345"), null);
});
