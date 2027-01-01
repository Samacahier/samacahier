"use client";

import { useState, type FormEvent } from "react";
import NumberField from "@/components/ui/NumberField";
import { mouvementerStock } from "@/lib/stocks/queries";
import type { TypeMouvement } from "@/lib/stocks/etat";
import type { Fournisseur, Stock } from "@/types/database";

type MouvementFormProps = {
  mode: "reception" | "correction";
  produit: Stock;
  fournisseurs: Fournisseur[];
  onFini: () => void;
};

const CHAMP = "rounded-xl border border-line bg-card px-3 py-3 text-ink";

const MOTIFS: { value: TypeMouvement; label: string }[] = [
  { value: "casse", label: "Cassé" },
  { value: "perte", label: "Perdu" },
  { value: "comptage", label: "Recompter" },
];

export default function MouvementForm({ mode, produit, fournisseurs, onFini }: MouvementFormProps) {
  const [type, setType] = useState<TypeMouvement>(mode === "reception" ? "reception" : "casse");
  const [quantite, setQuantite] = useState(0);
  const [prixAchat, setPrixAchat] = useState(produit.prix_achat ?? 0);
  const [fournisseurId, setFournisseurId] = useState(produit.fournisseur_id ?? "");
  const [observation, setObservation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const apres =
    type === "reception" ? produit.quantite + quantite : type === "comptage" ? quantite : produit.quantite - quantite;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    const resultat = await mouvementerStock(produit.id, {
      type,
      quantite,
      prixAchat: type === "reception" ? prixAchat : null,
      fournisseurId: type === "reception" ? fournisseurId : null,
      observation,
    });
    setLoading(false);
    if (resultat.error) setError(resultat.error);
    else onFini();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <p className="text-ink">
        <span className="font-medium">{produit.nom_article}</span> — en stock : {produit.quantite} {produit.unite}
      </p>

      {mode === "correction" && (
        <div className="grid grid-cols-3 gap-2">
          {MOTIFS.map((motif) => (
            <button
              key={motif.value}
              type="button"
              onClick={() => setType(motif.value)}
              aria-pressed={type === motif.value}
              className={`min-h-12 rounded-xl border px-2 ${
                type === motif.value ? "border-accent bg-accent text-white" : "border-line text-ink"
              }`}
            >
              {motif.label}
            </button>
          ))}
        </div>
      )}

      <label className="flex flex-col gap-1 text-sm text-ink-muted">
        {type === "reception" ? "Quantité reçue" : type === "comptage" ? "Quantité comptée en rayon" : "Quantité perdue"}
        <NumberField min={0} step={1} required value={quantite} onChange={setQuantite} className={CHAMP} />
      </label>

      {type === "reception" && (
        <>
          <label className="flex flex-col gap-1 text-sm text-ink-muted">
            Prix d&apos;achat à l&apos;unité (facultatif)
            <NumberField min={0} value={prixAchat} onChange={setPrixAchat} className={CHAMP} />
          </label>
          <label className="flex flex-col gap-1 text-sm text-ink-muted">
            Fournisseur (facultatif)
            <select value={fournisseurId} onChange={(event) => setFournisseurId(event.target.value)} className={CHAMP}>
              <option value="">Aucun</option>
              {fournisseurs.map((fournisseur) => (
                <option key={fournisseur.id} value={fournisseur.id}>
                  {fournisseur.nom}
                </option>
              ))}
            </select>
          </label>
        </>
      )}

      <label className="flex flex-col gap-1 text-sm text-ink-muted">
        Remarque (facultative)
        <input type="text" maxLength={200} value={observation} onChange={(event) => setObservation(event.target.value)} className={CHAMP} />
      </label>

      <p className="text-right font-semibold text-ink">
        Stock après : {apres} {produit.unite}
      </p>

      {error && <p className="text-sm text-status-impaye">{error}</p>}

      <button type="submit" disabled={loading} className="min-h-12 rounded-xl bg-accent font-medium text-white disabled:opacity-50">
        {loading ? "Enregistrement..." : "Valider"}
      </button>
    </form>
  );
}
