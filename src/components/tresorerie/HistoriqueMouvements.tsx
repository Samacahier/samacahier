"use client";

import { useState } from "react";
import { categorieDe, filtrer, libelleMode, modeDe, MODES, totaux, type Flux } from "@/lib/caisse/flux";
import { periode } from "@/lib/rapports/indicateurs";

const PERIODES = [
  { cle: "jour", libelle: "Aujourd'hui" },
  { cle: "semaine", libelle: "Cette semaine" },
  { cle: "mois", libelle: "Ce mois" },
  { cle: "tout", libelle: "Depuis le début" },
  { cle: "dates", libelle: "Dates au choix" },
];
const PAR_PAGE = 50;
const CHAMP = "min-h-12 w-full rounded-xl border border-line bg-card px-3 text-ink";
const fcfa = (montant: number) => `${montant.toLocaleString("fr-FR")} FCFA`;

export default function HistoriqueMouvements({ mouvements }: { mouvements: (Flux & { id: string })[] }) {
  const [cle, setCle] = useState("mois");
  const [categorie, setCategorie] = useState("");
  const [mode, setMode] = useState("");
  const [limite, setLimite] = useState(PAR_PAGE);

  const aujourdHui = new Date().toISOString().slice(0, 10);
  const [du, setDu] = useState(`${aujourdHui.slice(0, 7)}-01`);
  const [au, setAu] = useState(aujourdHui);
  const { debut, fin } = cle === "dates" ? { debut: du, fin: au } : periode(cle, aujourdHui);
  const visibles = filtrer(mouvements, { debut, fin, categorie, mode });
  const { entrees, sorties } = totaux(visibles);
  const categories = [...new Set(mouvements.map(categorieDe))].sort((a, b) => a.localeCompare(b, "fr"));

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-ink">Historique</h2>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <select aria-label="Période" value={cle} onChange={(event) => setCle(event.target.value)} className={CHAMP}>
          {PERIODES.map((p) => (
            <option key={p.cle} value={p.cle}>
              {p.libelle}
            </option>
          ))}
        </select>
        <select aria-label="Catégorie" value={categorie} onChange={(event) => setCategorie(event.target.value)} className={CHAMP}>
          <option value="">Toutes les catégories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select aria-label="Moyen de paiement" value={mode} onChange={(event) => setMode(event.target.value)} className={CHAMP}>
          <option value="">Tous les moyens</option>
          {[...new Set([...Object.keys(MODES), ...mouvements.map(modeDe)])].map((valeur) => (
            <option key={valeur} value={valeur}>
              {libelleMode(valeur)}
            </option>
          ))}
        </select>
      </div>

      {cle === "dates" && (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-sm text-ink-muted">
            Du
            <input type="date" value={du} max={au} onChange={(event) => setDu(event.target.value)} className={CHAMP} />
          </label>
          <label className="flex flex-col gap-1 text-sm text-ink-muted">
            Au
            <input type="date" value={au} min={du} onChange={(event) => setAu(event.target.value)} className={CHAMP} />
          </label>
        </div>
      )}

      <p className="text-sm text-ink-muted">
        Entrées {fcfa(entrees)} · Sorties {fcfa(sorties)}
      </p>

      {visibles.length === 0 ? (
        <p className="rounded-2xl bg-card p-4 text-sm text-ink-muted">Aucun mouvement pour ce choix.</p>
      ) : (
        <ul className="divide-y divide-line rounded-2xl bg-card px-4">
          {visibles.slice(0, limite).map((m) => (
            <li key={m.id} className="flex justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="break-words text-ink">{m.motif ?? categorieDe(m)}</p>
                <p className="text-sm text-ink-muted">
                  {m.date_mouvement.slice(0, 10).split("-").reverse().join("/")} · {categorieDe(m)} · {libelleMode(modeDe(m))}
                </p>
              </div>
              <p className={`shrink-0 font-medium ${m.type_mouvement === "entree" ? "text-status-paye" : "text-status-impaye"}`}>
                {m.type_mouvement === "entree" ? "+" : "-"}
                {fcfa(m.montant)}
              </p>
            </li>
          ))}
        </ul>
      )}

      {visibles.length > limite && (
        <button type="button" onClick={() => setLimite(limite + PAR_PAGE)} className="min-h-12 rounded-xl bg-secondary font-medium text-ink">
          Voir plus
        </button>
      )}
    </section>
  );
}
