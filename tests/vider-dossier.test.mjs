import { test } from "node:test";
import assert from "node:assert/strict";
import { charger } from "./charger.mjs";

const { viderDossier } = await charger("src/lib/commercants/vider-dossier.ts");

// Stockage en mémoire : des chemins complets, listés comme Supabase (un sous-dossier n'a pas d'id).
function faux(chemins, { retire = true, erreurListe = false, erreurRetrait = false } = {}) {
  const fichiers = new Set(chemins);
  return {
    fichiers,
    async list(dossier, { limit }) {
      if (erreurListe) return { data: null, error: new Error("liste") };
      const vus = new Map();
      for (const chemin of fichiers) {
        if (!chemin.startsWith(`${dossier}/`)) continue;
        const [nom, ...reste] = chemin.slice(dossier.length + 1).split("/");
        vus.set(nom, { name: nom, id: reste.length ? null : chemin });
      }
      return { data: [...vus.values()].slice(0, limit), error: null };
    },
    async remove(liste) {
      if (erreurRetrait) return { error: new Error("retrait") };
      if (retire) liste.forEach((c) => fichiers.delete(c));
      return { error: null };
    },
  };
}

test("vide le dossier du compte, sous-dossiers et pages comprises, sans toucher aux autres", async () => {
  const s = faux([...Array.from({ length: 150 }, (_, i) => `moi/${i}.png`), "moi/a/b/c.png", "autre/x.png"]);
  assert.equal(await viderDossier(s, "moi"), true);
  assert.deepEqual([...s.fichiers], ["autre/x.png"]);
});

test("échec de liste, de retrait, ou fichiers qui restent : false", async () => {
  assert.equal(await viderDossier(faux(["moi/a.png"], { erreurListe: true }), "moi"), false);
  assert.equal(await viderDossier(faux(["moi/a.png"], { erreurRetrait: true }), "moi"), false);
  assert.equal(await viderDossier(faux(["moi/a.png"], { retire: false }), "moi"), false);
});
