"use client";

import { useMemo, useState } from "react";
import PhotoProduit from "@/components/stocks/PhotoProduit";
import type { Stock } from "@/types/database";

// Choix du produit d'une vente, avec les photos (évolution n°2) : remplace
// la liste déroulante, où une photo ne peut pas s'afficher.
type ProduitPickerProps = {
  produits: Stock[];
  valeur: string;
  onChange: (id: string) => void;
};

const fcfa = (n: number | null) => (n == null ? "—" : `${n.toLocaleString("fr-FR")} F`);

export default function ProduitPicker({ produits, valeur, onChange }: ProduitPickerProps) {
  const choisi = produits.find((p) => p.id === valeur) ?? null;
  const [ouvert, setOuvert] = useState(!choisi);
  const [recherche, setRecherche] = useState("");

  const visibles = useMemo(() => {
    const terme = recherche.trim().toLowerCase();
    if (!terme) return produits;
    return produits.filter(
      (p) => p.nom_article.toLowerCase().includes(terme) || p.code_produit.toLowerCase().includes(terme),
    );
  }, [produits, recherche]);

  function choisir(id: string) {
    onChange(id);
    setOuvert(false);
    setRecherche("");
  }

  if (!ouvert) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-line bg-card p-2">
        {choisi ? (
          <>
            <PhotoProduit url={choisi.photo_url} nom={choisi.nom_article} taille="md" />
            <span className="flex-1">
              <span className="block font-medium text-ink">{choisi.nom_article}</span>
              <span className="text-xs text-ink-muted">
                {fcfa(choisi.prix_vente)} · stock {choisi.quantite} {choisi.unite}
              </span>
            </span>
          </>
        ) : (
          <span className="flex-1 px-1 text-ink-muted">Vente hors catalogue</span>
        )}
        <button
          type="button"
          onClick={() => setOuvert(true)}
          className="rounded-lg bg-secondary px-3 py-2 text-sm font-medium text-ink"
        >
          Changer
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line bg-card p-2">
      {produits.length > 6 && (
        <input
          type="search"
          value={recherche}
          onChange={(event) => setRecherche(event.target.value)}
          placeholder="Chercher un produit"
          className="rounded-lg border border-line bg-page px-3 py-2 text-ink"
        />
      )}
      <div className="grid max-h-72 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
        <button
          type="button"
          onClick={() => choisir("")}
          className={`flex min-h-[88px] flex-col items-center justify-center rounded-lg border p-2 text-center text-sm ${
            valeur === "" ? "border-accent bg-secondary" : "border-dashed border-line"
          }`}
        >
          <span className="font-medium text-ink">Hors catalogue</span>
          <span className="text-xs text-ink-muted">saisie libre</span>
        </button>
        {visibles.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => choisir(p.id)}
            aria-pressed={p.id === valeur}
            className={`flex flex-col items-center gap-1 rounded-lg border p-2 text-center ${
              p.id === valeur ? "border-accent bg-secondary" : "border-line"
            }`}
          >
            <PhotoProduit url={p.photo_url} nom={p.nom_article} taille="md" />
            <span className="line-clamp-2 text-sm font-medium text-ink">{p.nom_article}</span>
            <span className={`text-xs ${p.quantite <= p.seuil_alerte ? "text-status-impaye" : "text-ink-muted"}`}>
              {fcfa(p.prix_vente)} · {p.quantite} {p.unite}
            </span>
          </button>
        ))}
      </div>
      {visibles.length === 0 && <p className="px-1 text-sm text-ink-muted">Aucun produit trouvé.</p>}
    </div>
  );
}
