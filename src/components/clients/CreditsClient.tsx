"use client";

import { useState } from "react";
import Modal from "@/components/ui/Modal";
import EncaisserForm from "@/components/creances/EncaisserForm";
import { estEnRetard, reste } from "@/lib/clients/suivi";
import type { Creance } from "@/types/database";

export default function CreditsClient({ credits, aujourdHui, delai }: { credits: Creance[]; aujourdHui: string; delai?: number }) {
  const [aEncaisser, setAEncaisser] = useState<Creance | null>(null);
  const ouverts = credits.filter((c) => reste(c) > 0);

  if (ouverts.length === 0) return <p className="text-sm text-ink-muted">Rien à encaisser.</p>;

  return (
    <>
      <ul className="flex flex-col gap-3">
        {ouverts.map((credit) => (
          <li key={credit.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card p-4">
            <div>
              <p className="font-semibold text-ink">{reste(credit).toLocaleString("fr-FR")} FCFA</p>
              <p className="text-sm text-ink-muted">
                Depuis le {new Date(credit.created_at).toLocaleDateString("fr-FR", { timeZone: "UTC" })}
                {estEnRetard(credit, aujourdHui, delai) && <span className="font-medium text-status-impaye"> · En retard</span>}
              </p>
            </div>
            <button type="button" onClick={() => setAEncaisser(credit)} className="min-h-12 rounded-xl bg-accent px-4 font-medium text-white">
              Encaisser
            </button>
          </li>
        ))}
      </ul>

      {aEncaisser && (
        <Modal title="Encaisser un paiement" onClose={() => setAEncaisser(null)}>
          <EncaisserForm creance={aEncaisser} onFini={() => setAEncaisser(null)} />
        </Modal>
      )}
    </>
  );
}
