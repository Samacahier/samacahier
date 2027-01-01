// Calculs du panier, sans interface : partagés par le formulaire, la liste et le reçu.
import type { Composant, Pack, Stock, Vente, VenteAvecLignes } from "@/types/database";

export type LignePanier = {
  id?: string;
  produit_id: string | null;
  description: string;
  quantite: number;
  prix_unitaire: number;
  // Ligne d'un pack : produit_id est vide, le stock sort par les composants.
  pack_id?: string | null;
  composants?: Composant[] | null;
};

export function ajouterProduit(lignes: LignePanier[], produit: Stock | null): LignePanier[] {
  if (!produit) {
    return [...lignes, { produit_id: null, description: "", quantite: 1, prix_unitaire: 0 }];
  }
  const deja = lignes.findIndex((l) => l.produit_id === produit.id);
  if (deja >= 0) {
    return lignes.map((l, i) => (i === deja ? { ...l, quantite: l.quantite + 1 } : l));
  }
  return [
    ...lignes,
    { produit_id: produit.id, description: produit.nom_article, quantite: 1, prix_unitaire: produit.prix_vente ?? 0 },
  ];
}

export function ajouterPack(lignes: LignePanier[], pack: Pack): LignePanier[] {
  if (lignes.some((l) => l.pack_id === pack.id)) {
    return lignes.map((l) => (l.pack_id === pack.id ? { ...l, quantite: l.quantite + 1 } : l));
  }
  return [
    ...lignes,
    { produit_id: null, pack_id: pack.id, composants: pack.composants, description: pack.nom, quantite: 1, prix_unitaire: pack.prix },
  ];
}

/** Combien de packs le stock permet encore de faire. */
export function packsPossibles(pack: Pack, produits: Stock[]): number {
  const stock = new Map(produits.map((p) => [p.id, p.quantite]));
  return Math.max(0, Math.min(...pack.composants.map((c) => Math.floor((stock.get(c.produit_id) ?? 0) / c.quantite))));
}

export const estUnPack = (ligne: LignePanier) => Boolean(ligne.pack_id || ligne.composants);

export function sousTotal(lignes: Pick<LignePanier, "quantite" | "prix_unitaire">[]): number {
  return lignes.reduce((somme, l) => somme + l.quantite * l.prix_unitaire, 0);
}

// Une vente de l'ancien formulaire n'a pas de lignes : son en-tête en tient lieu.
export function lignesDeVente(vente: Vente & Partial<Pick<VenteAvecLignes, "vente_lignes">>): LignePanier[] {
  const lignes = vente.vente_lignes ?? [];
  if (lignes.length === 0) {
    const { produit_id, description, quantite, prix_unitaire } = vente;
    return [{ produit_id, description, quantite, prix_unitaire }];
  }
  return [...lignes]
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map(({ id, produit_id, description, quantite, prix_unitaire, pack_id, composants }) => ({
      id,
      pack_id,
      composants,
      produit_id,
      description,
      quantite,
      prix_unitaire,
    }));
}

/** Noms des produits demandés au-delà du stock (avertissement, jamais un blocage). */
export function depassements(lignes: LignePanier[], produits: Stock[], dejaVendues: LignePanier[] = []): string[] {
  const total = (liste: LignePanier[], id: string) =>
    liste.reduce((somme, l) => {
      const dansLePack = l.composants?.find((c) => c.produit_id === id)?.quantite ?? 0;
      return somme + (l.produit_id === id ? l.quantite : dansLePack * l.quantite);
    }, 0);

  return produits
    .filter((p) => {
      const demande = total(lignes, p.id);
      return demande > 0 && demande > p.quantite + total(dejaVendues, p.id);
    })
    .map((p) => p.nom_article);
}
