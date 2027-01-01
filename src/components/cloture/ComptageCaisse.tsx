"use client";

import { useState, type FormEvent } from "react";
import NumberField from "@/components/ui/NumberField";
import { COUPURES, messageEcart, totalCompte } from "@/lib/cloture/bilan";
import { enregistrerComptage } from "@/lib/cloture/queries";

const CHAMP = "min-h-12 w-full rounded-xl border border-line bg-card px-3 text-ink";
const fcfa = (montant: number) => `${montant.toLocaleString("fr-FR")} FCFA`;

type Props = {
  jour: string;
  especes: { fond: number; entrees: number; sorties: number; attendu: number; sansMoyen: number };
  cloture: { compte: number; attendu: number } | null;
};

export default function ComptageCaisse({ jour, especes, cloture }: Props) {
  const [comptage, setComptage] = useState<Record<number, number>>({});
  const [autres, setAutres] = useState(0);
  const [ouvert, setOuvert] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const total = totalCompte(comptage, autres);
  const resultat = cloture ? messageEcart(cloture.compte, cloture.attendu) : null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    const reponse = await enregistrerComptage(jour, total);
    setLoading(false);
    if (reponse.error) setError(reponse.error);
    else setOuvert(false);
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-card p-4">
      <h2 className="text-lg font-semibold text-ink">Compter la caisse</h2>

      <dl className="flex flex-col gap-1 text-sm text-ink-muted">
        {[
          ["Au départ", especes.fond],
          ["Espèces reçues", especes.entrees],
          ["Espèces sorties", especes.sorties],
        ].map(([libelle, montant]) => (
          <div key={libelle} className="flex justify-between gap-3">
            <dt>{libelle}</dt>
            <dd>{fcfa(montant as number)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-3 border-t border-line pt-1 text-base font-semibold text-ink">
          <dt>Attendu dans la caisse</dt>
          <dd>{fcfa(especes.attendu)}</dd>
        </div>
      </dl>
      {especes.sansMoyen > 0 && (
        <p className="text-sm text-ink-muted">
          {fcfa(especes.sansMoyen)} de mouvements sans moyen de paiement ne sont pas comptés.
        </p>
      )}

      {cloture && resultat && (
        <p className={`font-medium ${resultat.juste ? "text-status-paye" : "text-status-impaye"}`}>
          Compté : {fcfa(cloture.compte)} · {resultat.texte}
        </p>
      )}

      {!ouvert ? (
        <button type="button" onClick={() => setOuvert(true)} className="min-h-12 rounded-xl bg-accent font-medium text-white">
          {cloture ? "Recompter" : "Compter les billets et pièces"}
        </button>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {COUPURES.map((valeur) => (
              <label key={valeur} className="flex flex-col gap-1 text-sm text-ink-muted">
                Nombre de {valeur.toLocaleString("fr-FR")} F
                <NumberField
                  min={0}
                  value={comptage[valeur] ?? 0}
                  onChange={(nombre) => setComptage((c) => ({ ...c, [valeur]: nombre }))}
                  className={CHAMP}
                />
              </label>
            ))}
            <label className="flex flex-col gap-1 text-sm text-ink-muted">
              Autre monnaie (FCFA)
              <NumberField min={0} value={autres} onChange={setAutres} className={CHAMP} />
            </label>
          </div>
          <p className="text-lg font-semibold text-ink">Compté : {fcfa(total)}</p>
          {error && <p className="text-sm text-status-impaye">{error}</p>}
          <button type="submit" disabled={loading} className="min-h-12 rounded-xl bg-accent font-medium text-white disabled:opacity-50">
            {loading ? "Enregistrement..." : "Enregistrer le comptage"}
          </button>
        </form>
      )}
    </section>
  );
}
