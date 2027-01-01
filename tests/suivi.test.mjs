import { test } from "node:test";
import assert from "node:assert/strict";
import { charger } from "./charger.mjs";

// suivi.ts importe la normalisation des numéros par un alias : on la charge à part.
const s = await charger("src/lib/clients/suivi.ts", { "@/lib/admin/relance": "src/lib/admin/relance.ts" });

const credit = (extra) => ({ id: "c", client_id: "1", client_nom: "Awa", montant: 5000, montant_rembourse: 0, statut: "en_cours", date_echeance: null, created_at: "2026-11-01T10:00:00Z", ...extra });

test("retard : échéance dépassée, sinon 30 jours", () => {
  assert.equal(s.estEnRetard(credit(), "2026-12-01"), false);
  assert.equal(s.estEnRetard(credit(), "2026-12-02"), true);
  assert.equal(s.estEnRetard(credit({ date_echeance: "2027-01-01" }), "2026-12-30"), false);
  assert.equal(s.estEnRetard(credit({ date_echeance: "2026-12-29" }), "2026-12-30"), true);
  assert.equal(s.estEnRetard(credit({ montant_rembourse: 5000 }), "2026-12-30"), false);
});

test("crédits d'un client : lien, sinon nom", () => {
  const liste = [credit({ id: "a" }), credit({ id: "b", client_id: null, client_nom: " awa " }), credit({ id: "x", client_id: "2" })];
  assert.deepEqual(s.creditsDuClient({ id: "1", nom: "Awa" }, liste).map((c) => c.id), ["a", "b"]);
  assert.equal(s.totalDu(liste.slice(0, 2)), 10000);
});

test("paiements : par crédit, ou par nom seulement s'il est unique", () => {
  const p = (extra) => ({ creance_id: null, montant: 1, motif: null, mode_paiement: null, date_mouvement: "2026-12-01", ...extra });
  const liste = [p({ creance_id: "a" }), p({ creance_id: "z", motif: "Remboursement Awa — Espèces" }), p({ motif: "Remboursement Awa — Wave" }), p({ motif: "Remboursement Awa Diop — Wave" })];
  assert.equal(s.paiementsDuClient({ nom: "Awa" }, new Set(["a"]), liste, ["Awa", "Modou"]).length, 2);
  assert.equal(s.paiementsDuClient({ nom: "Awa" }, new Set(["a"]), liste, ["Awa", "awa"]).length, 1);
});

test("retards regroupés par client, plus grosses sommes d'abord", () => {
  const r = s.retardsParClient([credit(), credit({ id: "d" }), credit({ client_id: null, client_nom: "Modou", montant: 20000 })], "2026-12-30");
  assert.deepEqual(r.map((x) => [x.nom, x.montant]), [["Modou", 20000], ["Awa", 10000]]);
});

test("relance : seulement avec un numéro sénégalais et une dette", () => {
  assert.match(s.lienRelanceClient("77 123 45 67", "Awa", 5000, "Boutique"), /^https:\/\/wa\.me\/221771234567\?text=Bonjour%20Awa/);
  assert.equal(s.lienRelanceClient(null, "Awa", 5000, "B"), null);
  assert.equal(s.lienRelanceClient("771234567", "Awa", 0, "B"), null);
});

test("retard : délai choisi par le commerçant, l'échéance reste prioritaire", () => {
  assert.equal(s.estEnRetard(credit(), "2026-11-10", 7), true);
  assert.equal(s.estEnRetard(credit(), "2026-12-30", 90), false);
  assert.equal(s.estEnRetard(credit({ date_echeance: "2027-01-01" }), "2026-12-30", 7), false);
  assert.equal(s.retardsParClient([credit()], "2026-11-10", 7).length, 1);
});
