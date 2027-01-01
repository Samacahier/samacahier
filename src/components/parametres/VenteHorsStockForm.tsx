"use client";

import { useState } from "react";
import { updateCommercant } from "@/lib/commercants/queries";

export default function VenteHorsStockForm({ commercantId, autorisee }: { commercantId: string; autorisee: boolean }) {
  const [coche, setCoche] = useState(autorisee);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function changer(valeur: boolean) {
    setCoche(valeur);
    setInfo(null);
    setLoading(true);
    const { error } = await updateCommercant(commercantId, { vente_hors_stock: valeur });
    setLoading(false);
    if (error) setCoche(!valeur);
    setInfo(error ?? "Réglage enregistré.");
  }

  return (
    <div className="rounded-2xl bg-card p-4">
      <h2 className="mb-1 font-semibold text-ink">Stock</h2>
      <label className="flex min-h-12 items-center gap-3 text-ink">
        <input type="checkbox" checked={coche} disabled={loading} onChange={(event) => changer(event.target.checked)} className="h-5 w-5 shrink-0" />
        Autoriser la vente hors stock
      </label>
      <p className="text-sm text-ink-muted">
        Décoché, une vente qui dépasse le stock est refusée sur le site. L&apos;application téléphone, elle, vend toujours.
      </p>
      {info && <p className="mt-2 text-sm text-ink-muted">{info}</p>}
    </div>
  );
}
