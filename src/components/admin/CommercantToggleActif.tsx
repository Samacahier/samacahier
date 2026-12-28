"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toggleCommercantActif } from "@/lib/commercants/admin-actions";
import MotifForm from "@/components/admin/MotifForm";

type CommercantToggleActifProps = {
  commercantId: string;
  actif: boolean;
};

export default function CommercantToggleActif({
  commercantId,
  actif,
}: CommercantToggleActifProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [saisie, setSaisie] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function handleConfirmer(motif: string) {
    setLoading(true);
    setErreur(null);
    const res = await toggleCommercantActif(commercantId, !actif, motif);
    setLoading(false);
    if (res.error) {
      setErreur(res.error);
      return;
    }
    setSaisie(false);
    router.refresh();
  }

  if (saisie) {
    return (
      <div className="flex flex-col gap-2">
        <MotifForm
          question={
            actif
              ? "Désactiver ce compte ? Il ne pourra plus se connecter tant qu'il n'est pas réactivé."
              : "Réactiver ce compte ?"
          }
          confirmer={actif ? "Désactiver" : "Réactiver"}
          loading={loading}
          onConfirmer={handleConfirmer}
          onAnnuler={() => setSaisie(false)}
        />
        {erreur && <p className="text-sm text-status-impaye">{erreur}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => setSaisie(true)}
        className={`rounded-xl px-4 py-2 font-medium ${
          actif ? "bg-status-impaye-bg text-status-impaye" : "bg-status-paye-bg text-status-paye"
        }`}
      >
        {actif ? "Désactiver le compte" : "Réactiver le compte"}
      </button>
      {erreur && <p className="text-sm text-status-impaye">{erreur}</p>}
    </div>
  );
}
