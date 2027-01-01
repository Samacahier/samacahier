"use client";

import type { Moyen } from "@/lib/caisse/moyens";
import { useMoyens } from "@/components/parametres/MoyensProvider";
import { useState, type FormEvent } from "react";
import NumberField from "@/components/ui/NumberField";
import { encaisserCreance } from "@/lib/creances/queries";
import type { Creance } from "@/types/database";

const CHAMP = "rounded-xl border border-line bg-card px-3 py-3 text-ink";

export default function EncaisserForm({ creance, onFini }: { creance: Creance; onFini: () => void }) {
  const reste = creance.montant - creance.montant_rembourse;
  const aujourdHui = new Date().toISOString().slice(0, 10);
  const [montant, setMontant] = useState(reste);
  const [mode, setMode] = useState<Moyen>("especes");
  const moyens = useMoyens();
  const [date, setDate] = useState(aujourdHui);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    const resultat = await encaisserCreance(creance.id, { montant, mode, date });
    setLoading(false);
    if (resultat.error) setError(resultat.error);
    else onFini();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <p className="text-ink">
        <span className="font-medium">{creance.client_nom}</span> doit encore {reste.toLocaleString("fr-FR")} FCFA
      </p>
      <label className="flex flex-col gap-1 text-sm text-ink-muted">
        Montant reçu (FCFA)
        <NumberField min={0} required value={montant} onChange={setMontant} className={CHAMP} />
      </label>
      <label className="flex flex-col gap-1 text-sm text-ink-muted">
        Moyen de paiement
        <select value={mode} onChange={(event) => setMode(event.target.value as typeof mode)} className={CHAMP}>
          {moyens.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm text-ink-muted">
        Date
        <input type="date" required max={aujourdHui} value={date} onChange={(event) => setDate(event.target.value)} className={CHAMP} />
      </label>

      {error && <p className="text-sm text-status-impaye">{error}</p>}

      <button type="submit" disabled={loading} className="min-h-12 rounded-xl bg-accent font-medium text-white disabled:opacity-50">
        {loading ? "Enregistrement..." : "Valider le paiement"}
      </button>
    </form>
  );
}
