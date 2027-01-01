"use client";

import { dateFr } from "@/lib/utils/format";
import { useEffect, useState } from "react";
import { getHistoriqueProduit } from "@/lib/stocks/queries";
import type { EntreeHistorique } from "@/lib/stocks/etat";
import type { Stock } from "@/types/database";

export default function HistoriqueStock({ produit }: { produit: Stock }) {
  const [resultat, setResultat] = useState<{ error: string | null; entrees: EntreeHistorique[] } | null>(null);

  useEffect(() => {
    let actif = true;
    getHistoriqueProduit(produit.id).then((r) => {
      if (actif) setResultat(r);
    });
    return () => {
      actif = false;
    };
  }, [produit.id]);

  if (!resultat) return <p className="text-sm text-ink-muted">Chargement...</p>;
  if (resultat.error) return <p className="text-sm text-status-impaye">{resultat.error}</p>;
  if (resultat.entrees.length === 0) return <p className="text-sm text-ink-muted">Aucun mouvement pour ce produit.</p>;

  return (
    <ul className="flex flex-col divide-y divide-line">
      {resultat.entrees.map((entree) => (
        <li key={entree.id} className="flex items-start justify-between gap-3 py-2">
          <span className="min-w-0">
            <span className="block text-ink">
              {entree.libelle} · {dateFr(entree.date)}
            </span>
            {entree.detail && <span className="block break-words text-xs text-ink-muted">{entree.detail}</span>}
          </span>
          <span className={`shrink-0 font-semibold ${entree.quantite > 0 ? "text-status-paye" : "text-status-impaye"}`}>
            {entree.quantite > 0 ? "+" : ""}
            {entree.quantite} {produit.unite}
          </span>
        </li>
      ))}
    </ul>
  );
}
