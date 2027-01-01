"use client";

import { useMemo, useState } from "react";
import PhotoProduit from "@/components/stocks/PhotoProduit";
import { packsPossibles } from "@/lib/ventes/panier";
import type { Pack, Stock } from "@/types/database";

// Choix du produit d'une vente, avec les photos (évolution n°2) : remplace
// la liste déroulante, où une photo ne peut pas s'afficher.
type ProduitPickerProps = {
  produits: Stock[];
  packs?: Pack[];
  onAjouterPack?: (pack: Pack) => void;
  // Quantité déjà au panier, par produit ou par pack.
  auPanier: Map<string, number>;
  // null : ligne hors catalogue.
  onAjouter: (produit: Stock | null) => void;
};

const fcfa = (n: number | null) => (n == null ? "—" : `${n.toLocaleString("fr-FR")} F`);

export default function ProduitPicker({ produits, packs = [], onAjouterPack, auPanier, onAjouter }: ProduitPickerProps) {
  const [recherche, setRecherche] = useState("");

  const visibles = useMemo(() => {
    const terme = recherche.trim().toLowerCase();
    if (!terme) return produits;
    return produits.filter(
      (p) => p.nom_article.toLowerCase().includes(terme) || p.code_produit.toLowerCase().includes(terme),
    );
  }, [produits, recherche]);

  const terme = recherche.trim().toLowerCase();
  const packsVisibles = packs.filter((p) => p.actif && p.nom.toLowerCase().includes(terme));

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
          onClick={() => onAjouter(null)}
          className="flex min-h-[88px] flex-col items-center justify-center rounded-lg border border-dashed border-line p-2 text-center text-sm"
        >
          <span className="font-medium text-ink">Hors catalogue</span>
          <span className="text-xs text-ink-muted">saisie libre</span>
        </button>
        {packsVisibles.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onAjouterPack?.(p)}
            aria-pressed={auPanier.has(p.id)}
            className={`flex min-h-[88px] flex-col items-center justify-center gap-1 rounded-lg border p-2 text-center ${
              auPanier.has(p.id) ? "border-accent bg-secondary" : "border-line"
            }`}
          >
            <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-accent-dark">Pack</span>
            <span className="line-clamp-2 text-sm font-medium text-ink">
              {p.nom}
              {auPanier.has(p.id) && ` × ${auPanier.get(p.id)}`}
            </span>
            <span className={`text-xs ${packsPossibles(p, produits) === 0 ? "text-status-impaye" : "text-ink-muted"}`}>
              {fcfa(p.prix)} · {packsPossibles(p, produits)} possible(s)
            </span>
          </button>
        ))}
        {visibles.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onAjouter(p)}
            aria-pressed={auPanier.has(p.id)}
            className={`flex flex-col items-center gap-1 rounded-lg border p-2 text-center ${
              auPanier.has(p.id) ? "border-accent bg-secondary" : "border-line"
            }`}
          >
            <PhotoProduit url={p.photo_url} nom={p.nom_article} taille="md" />
            <span className="line-clamp-2 text-sm font-medium text-ink">
              {p.nom_article}
              {auPanier.has(p.id) && ` × ${auPanier.get(p.id)}`}
            </span>
            <span className={`text-xs ${p.quantite <= p.seuil_alerte ? "text-status-impaye" : "text-ink-muted"}`}>
              {fcfa(p.prix_vente)} · {p.quantite} {p.unite === "unité" && p.quantite > 1 ? "unités" : p.unite}
            </span>
          </button>
        ))}
      </div>
      {visibles.length === 0 && packsVisibles.length === 0 && <p className="px-1 text-sm text-ink-muted">Aucun produit trouvé.</p>}
    </div>
  );
}
