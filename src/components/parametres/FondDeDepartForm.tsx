"use client";

import { useState, type FormEvent } from "react";
import NumberField from "@/components/ui/NumberField";
import { updateCommercant } from "@/lib/commercants/queries";

const CHAMP = "min-h-12 rounded-xl border border-line bg-card px-3 text-ink";

export default function FondDeDepartForm({ commercantId, caisse, poche }: { commercantId: string; caisse: number; poche: number }) {
  const [montantCaisse, setMontantCaisse] = useState(caisse);
  const [montantPoche, setMontantPoche] = useState(poche);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setInfo(null);
    const { error } = await updateCommercant(commercantId, {
      solde_initial_caisse: montantCaisse,
      solde_initial_poche: montantPoche,
    });
    setLoading(false);
    setInfo(error ?? "Fond de départ enregistré.");
  }

  return (
    <div id="fond-de-depart" className="rounded-2xl bg-card p-4">
      <h2 className="mb-1 font-semibold text-ink">Fond de départ</h2>
      <p className="mb-3 text-sm text-ink-muted">L&apos;argent que vous aviez avant votre premier enregistrement.</p>
      <form onSubmit={handleSubmit} className="flex max-w-xs flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm text-ink-muted">
          Ma Caisse (FCFA)
          <NumberField min={0} required value={montantCaisse} onChange={setMontantCaisse} className={CHAMP} />
        </label>
        <label className="flex flex-col gap-1 text-sm text-ink-muted">
          Ma Poche (FCFA)
          <NumberField min={0} required value={montantPoche} onChange={setMontantPoche} className={CHAMP} />
        </label>
        {info && <p className="text-sm text-ink-muted">{info}</p>}
        <button type="submit" disabled={loading} className="min-h-12 self-start rounded-xl bg-accent px-4 font-medium text-white disabled:opacity-50">
          {loading ? "Enregistrement..." : "Enregistrer"}
        </button>
      </form>
    </div>
  );
}
