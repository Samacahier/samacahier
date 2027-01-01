import test from "node:test";
import assert from "node:assert/strict";
import { charger } from "./charger.mjs";

const { dateFr, montantsLisibles } = await charger("src/lib/utils/format.ts");

test("date à la française", () => assert.equal(dateFr("2026-12-31"), "31/12/2026"));
test("montants du journal séparés par milliers, pas les codes", () => {
  assert.equal(montantsLisibles("VTE00007 · Riz · 145000 FCFA").replace(/\s/g, " "), "VTE00007 · Riz · 145 000 FCFA");
});
