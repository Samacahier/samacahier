"use client";

import { useState, type FormEvent } from "react";
import NumberField from "@/components/ui/NumberField";
import { updateCommercant } from "@/lib/commercants/queries";

export default function DelaiAlerteForm({ commercantId, delai }: { commercantId: string; delai: number }) {
  const [jours, setJours] = useState(delai);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!Number.isInteger(jours) || jours < 1 || jours > 365) {
      setInfo("Choisissez un nombre de jours entre 1 et 365.");
      return;
    }
    setLoading(true);
    setInfo(null);
    const { error } = await updateCommercant(commercantId, { delai_alerte_jours: jours });
    setLoading(false);
    setInfo(error ?? "Délai enregistré.");
  }

  return (
    <div id="delai-alerte" className="rounded-2xl bg-card p-4">
      <h2 className="mb-1 font-semibold text-ink">Crédits en retard</h2>
      <p className="mb-3 text-sm text-ink-muted">Sans date d&apos;échéance, un crédit est en retard après ce nombre de jours.</p>
      <form onSubmit={handleSubmit} className="flex max-w-xs flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm text-ink-muted">
          Nombre de jours
          <NumberField min={1} required value={jours} onChange={setJours} className="min-h-12 rounded-xl border border-line bg-card px-3 text-ink" />
        </label>
        {info && <p className="text-sm text-ink-muted">{info}</p>}
        <button type="submit" disabled={loading} className="min-h-12 self-start rounded-xl bg-accent px-4 font-medium text-white disabled:opacity-50">
          {loading ? "Enregistrement..." : "Enregistrer"}
        </button>
      </form>
    </div>
  );
}
