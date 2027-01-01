"use client";

import { useMoyens } from "@/components/parametres/MoyensProvider";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useBoutique } from "@/components/equipe/DroitsProvider";
import SoldeCard from "./SoldeCard";
import MouvementModal from "./MouvementModal";
import HistoriqueMouvements from "./HistoriqueMouvements";
import { libelleMode, soldesParMode, totaux, type Mode } from "@/lib/caisse/flux";
import type { MouvementCaisseDetail } from "@/lib/caisse/queries";
import type { Caisse } from "@/types/database";

type PocheTresorerieProps = {
  typePoche: Caisse["type_poche"];
  label: string;
  devise: string;
  soldeInitial: number;
  mouvements: MouvementCaisseDetail[];
};

type Action = "entree" | "sortie" | "transfert";

const ACTIONS: { action: Action; libelle: string; style: string }[] = [
  { action: "entree", libelle: "Faire entrer", style: "bg-accent text-white" },
  { action: "sortie", libelle: "Sortir", style: "bg-secondary text-ink" },
  { action: "transfert", libelle: "Déplacer", style: "border border-line bg-card text-ink" },
];

export default function PocheTresorerie({ typePoche, label, devise, soldeInitial, mouvements }: PocheTresorerieProps) {
  const router = useRouter();
  const boutique = useBoutique();
  const moyens = useMoyens();
  const [action, setAction] = useState<Action | null>(null);

  const mouvementsPoche = mouvements.filter((m) => m.type_poche === typePoche);
  const { entrees, sorties } = totaux(mouvementsPoche);
  const soldes = soldesParMode(mouvementsPoche, soldeInitial);

  function handleSuccess() {
    setAction(null);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <SoldeCard devise={devise} soldeInitial={soldeInitial} entrees={entrees} sorties={sorties} />

      {boutique.proprietaire && (
        <Link href="/parametres#fond-de-depart" className="flex min-h-12 w-fit items-center text-sm text-ink underline">
          Modifier le fond de départ
        </Link>
      )}

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[...new Set<Mode>([...Object.keys(soldes), ...moyens.map((m) => m.value)])]
          // Un moyen non proposé n'apparaît que s'il porte de l'argent.
          .filter((mode) => (soldes[mode] ?? 0) !== 0 || moyens.some((m) => m.value === mode))
          .map((mode) => (
            <div key={mode} className="rounded-2xl bg-card p-3">
              <dt className="text-sm text-ink-muted">{libelleMode(mode)}</dt>
              <dd className="font-semibold text-ink">
                {(soldes[mode] ?? 0).toLocaleString("fr-FR")} {devise}
              </dd>
            </div>
          ))}
      </dl>

      <div className="flex gap-2">
        {ACTIONS.map((a) => (
          <button key={a.action} type="button" onClick={() => setAction(a.action)} className={`min-h-12 flex-1 rounded-xl px-2 font-medium ${a.style}`}>
            {a.libelle}
          </button>
        ))}
      </div>

      <HistoriqueMouvements key={typePoche} mouvements={mouvementsPoche} />

      {action && (
        <MouvementModal
          typePoche={typePoche}
          action={action}
          labelPoche={label}
          onClose={() => setAction(null)}
          onSuccess={handleSuccess}
        />
      )}
    </div>
  );
}
