"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { definirJoursInactivite } from "@/lib/admin/inactivite";

export default function SeuilInactivite({ jours }: { jours: number }) {
  const router = useRouter();
  const [valeur, setValeur] = useState(String(jours));
  const [loading, setLoading] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function enregistrer(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setErreur(null);
    const { error } = await definirJoursInactivite(Number(valeur));
    setLoading(false);
    if (error) setErreur(error);
    else router.refresh();
  }

  return (
    <form onSubmit={enregistrer} className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-card p-4">
      <label className="flex items-center gap-2 text-sm text-ink">
        Un commerçant est inactif après
        <input
          type="number"
          min={1}
          max={365}
          required
          value={valeur}
          onChange={(event) => setValeur(event.target.value)}
          className="w-20 rounded-xl border border-line bg-card px-3 py-2 text-ink"
        />
        jours
      </label>
      <button
        type="submit"
        disabled={loading || Number(valeur) === jours}
        className="rounded-xl bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
      >
        {loading ? "Enregistrement..." : "Enregistrer"}
      </button>
      <p className="w-full text-xs text-ink-muted">Ce réglage vaut pour toute l&apos;équipe et tous les écrans.</p>
      {erreur && <p className="w-full text-sm text-status-impaye">{erreur}</p>}
    </form>
  );
}
