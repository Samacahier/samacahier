"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ouvrirAcces } from "@/lib/admin/acces";
import { MESSAGE_MOTIF_REQUIS, motifValide } from "@/lib/admin/motif";

const MOTIFS_COURANTS = [
  "Demande d'aide du commerçant",
  "Réclamation du commerçant",
  "Problème de synchronisation",
  "Contrôle de fraude",
];

// Ouverture motivée (30 min) de l'accès aux ventes, clients et crédits d'une
// boutique. Le motif est vérifié ici pour l'ergonomie, puis par le serveur
// et par la base, qui le garde dans le journal.
export default function AccesDonneesForm({ commercantId }: { commercantId: string }) {
  const router = useRouter();
  const [motif, setMotif] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!motifValide(motif)) {
      setErreur(MESSAGE_MOTIF_REQUIS);
      return;
    }
    setLoading(true);
    setErreur(null);
    const res = await ouvrirAcces(commercantId, motif);
    setLoading(false);
    if ("error" in res) {
      setErreur(res.error);
      return;
    }
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3 rounded-2xl bg-card p-4">
      <h2 className="font-semibold text-ink">Ventes, clients et crédits</h2>
      <p className="text-sm text-ink-muted">
        Ces données appartiennent au commerçant. Pour les consulter, indiquez pourquoi : l&apos;accès
        est ouvert 30 minutes, pour cette boutique seulement, et noté dans le journal.
      </p>
      <div className="flex flex-wrap gap-2">
        {MOTIFS_COURANTS.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMotif(m)}
            className="min-h-12 rounded-xl border border-line px-3 py-2 text-sm text-ink hover:bg-page"
          >
            {m}
          </button>
        ))}
      </div>
      <label className="text-sm text-ink-muted" htmlFor="motif-acces">
        Motif (obligatoire)
      </label>
      <textarea
        id="motif-acces"
        value={motif}
        onChange={(e) => setMotif(e.target.value)}
        rows={2}
        required
        className="rounded-xl border border-line bg-page p-2 text-ink"
      />
      {erreur && <p className="text-sm text-status-impaye">{erreur}</p>}
      <button
        type="submit"
        disabled={loading}
        className="min-h-12 self-start rounded-xl bg-accent px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        {loading ? "Ouverture..." : "Ouvrir l'accès 30 min"}
      </button>
    </form>
  );
}

function resteAvant(expireLe: string, maintenant: number): number {
  return Math.max(0, new Date(expireLe).getTime() - maintenant);
}

// Compte à rebours de l'autorisation en cours ; à l'expiration, la page est
// rechargée (la base ne renvoie plus rien de toute façon).
export function CompteAReboursAcces({ expireLe }: { expireLe: string }) {
  const router = useRouter();
  const [reste, setReste] = useState(() => resteAvant(expireLe, Date.now()));

  useEffect(() => {
    const minuteur = setInterval(() => {
      const r = resteAvant(expireLe, Date.now());
      setReste(r);
      if (r === 0) {
        clearInterval(minuteur);
        router.refresh();
      }
    }, 1000);
    return () => clearInterval(minuteur);
  }, [expireLe, router]);

  const minutes = Math.floor(reste / 60000);
  const secondes = Math.floor((reste % 60000) / 1000);
  const heure = new Date(expireLe).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

  return (
    <p className="rounded-xl bg-status-credit-bg px-3 py-2 text-sm text-status-credit">
      Accès ouvert jusqu&apos;à {heure} — il reste {minutes} min {String(secondes).padStart(2, "0")} s.
    </p>
  );
}
