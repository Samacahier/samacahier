"use client";

import { useState, type FormEvent } from "react";
import { MESSAGE_MOTIF_REQUIS, motifValide } from "@/lib/admin/motif";

type MotifFormProps = {
  question: string;
  confirmer: string;
  loading: boolean;
  onConfirmer: (motif: string) => void;
  onAnnuler: () => void;
};

// Confirmation d'une action sensible : le motif est obligatoire, il est
// vérifié ici pour l'ergonomie et de nouveau côté serveur.
export default function MotifForm({
  question,
  confirmer,
  loading,
  onConfirmer,
  onAnnuler,
}: MotifFormProps) {
  const [motif, setMotif] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!motifValide(motif)) {
      setErreur(MESSAGE_MOTIF_REQUIS);
      return;
    }
    setErreur(null);
    onConfirmer(motif.trim());
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-2 rounded-xl border border-line bg-page p-4"
    >
      <p className="text-sm text-ink">{question}</p>
      <label className="text-sm text-ink-muted" htmlFor="motif-action">
        Motif (obligatoire, gardé dans le journal)
      </label>
      <textarea
        id="motif-action"
        value={motif}
        onChange={(e) => setMotif(e.target.value)}
        rows={2}
        required
        className="rounded-xl border border-line bg-card p-2 text-ink"
      />
      {erreur && <p className="text-sm text-status-impaye">{erreur}</p>}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={loading}
          className="rounded-xl bg-accent px-4 py-2 font-medium text-white disabled:opacity-50"
        >
          {loading ? "..." : confirmer}
        </button>
        <button
          type="button"
          onClick={onAnnuler}
          disabled={loading}
          className="rounded-xl px-4 py-2 font-medium text-ink-muted disabled:opacity-50"
        >
          Annuler
        </button>
      </div>
    </form>
  );
}
