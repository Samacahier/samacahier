import { test } from "node:test";
import assert from "node:assert/strict";
import { charger } from "./charger.mjs";

const { moyensProposes, refusNouveauMoyen } = await charger("src/lib/caisse/moyens.ts");
const valeurs = (actifs, courant) => moyensProposes(actifs, courant).map((m) => m.value);

test("moyens proposés : ceux de la boutique, plus celui déjà enregistré", () => {
  assert.deepEqual(valeurs(["cheque", "especes"]), ["especes", "cheque"]);
  assert.deepEqual(valeurs(["especes"], "virement"), ["especes", "virement"]);
});

test("moyen ajouté par le commerçant : proposé, gardé sur une ancienne opération", () => {
  assert.deepEqual(valeurs(["especes", "Wave"]), ["especes", "Wave"]);
  assert.deepEqual(valeurs(["especes"], "Wave"), ["especes", "Wave"]);
});

test("refus d'un nom vide, trop long ou déjà pris", () => {
  assert.equal(refusNouveauMoyen("Wave", ["especes"]), null);
  for (const nom of ["  ", "x".repeat(31), "espèces", "CHEQUE", "wave"]) {
    assert.ok(refusNouveauMoyen(nom, ["especes", "Wave"]), nom);
  }
});
