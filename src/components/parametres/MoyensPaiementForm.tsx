"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ajoutes, MOYENS, refusNouveauMoyen } from "@/lib/caisse/moyens";
import { updateCommercant } from "@/lib/commercants/queries";

export default function MoyensPaiementForm({ commercantId, actifs }: { commercantId: string; actifs: string[] }) {
  const router = useRouter();
  const [choisis, setChoisis] = useState(actifs);
  const [nouveau, setNouveau] = useState("");
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function enregistrer(apres: string[]) {
    const avant = choisis;
    setChoisis(apres);
    setInfo(null);
    setLoading(true);
    const { error } = await updateCommercant(commercantId, { moyens_paiement: apres });
    setLoading(false);
    if (error) setChoisis(avant);
    else router.refresh();
    setInfo(error ?? "Réglage enregistré.");
    return !error;
  }

  async function ajouter(event: FormEvent) {
    event.preventDefault();
    const refus = refusNouveauMoyen(nouveau, choisis);
    if (refus) return setInfo(refus);
    if (await enregistrer([...choisis, nouveau.trim()])) setNouveau("");
  }

  const lignes = [...MOYENS, ...ajoutes(choisis).map((nom) => ({ value: nom, label: nom }))];

  return (
    <div id="moyens-paiement" className="rounded-2xl bg-card p-4">
      <h2 className="mb-1 font-semibold text-ink">Moyens de paiement</h2>
      <p className="mb-2 text-sm text-ink-muted">Ceux qui vous sont proposés quand vous saisissez de l&apos;argent.</p>
      {lignes.map((moyen) => (
        <label key={moyen.value} className="flex min-h-12 items-center gap-3 text-ink">
          <input
            type="checkbox"
            className="h-5 w-5 shrink-0"
            checked={choisis.includes(moyen.value)}
            disabled={loading || moyen.value === "especes"}
            onChange={(event) =>
              enregistrer(event.target.checked ? [...choisis, moyen.value] : choisis.filter((m) => m !== moyen.value))
            }
          />
          {moyen.label}
        </label>
      ))}
      <form onSubmit={ajouter} className="mt-2 flex gap-2">
        <input
          aria-label="Nom du moyen à ajouter"
          placeholder="Ex. : Wave"
          maxLength={30}
          value={nouveau}
          onChange={(event) => setNouveau(event.target.value)}
          className="min-h-12 min-w-0 flex-1 rounded-xl border border-line bg-card px-3 text-ink"
        />
        <button type="submit" disabled={loading || !nouveau.trim()} className="min-h-12 rounded-xl bg-accent px-4 font-medium text-white disabled:opacity-50">
          Ajouter
        </button>
      </form>
      {info && <p className="mt-2 text-sm text-ink-muted">{info}</p>}
    </div>
  );
}
