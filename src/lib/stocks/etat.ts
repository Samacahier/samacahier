// État du stock et historique d'un produit, sans interface.
export type EtatStock = "ok" | "bas" | "rupture";

export function etatStock({ quantite, seuil_alerte }: { quantite: number; seuil_alerte: number }): EtatStock {
  if (quantite <= 0) return "rupture";
  return quantite <= seuil_alerte ? "bas" : "ok";
}

export function enAlerte(produit: { quantite: number; seuil_alerte: number }): boolean {
  const etat = etatStock(produit);
  return etat === "bas" || etat === "rupture";
}

export type TypeMouvement = "reception" | "casse" | "perte" | "comptage";

export type EntreeHistorique = {
  id: string;
  date: string;
  moment: string;
  libelle: string;
  // Signée : positive = entrée en stock, négative = sortie.
  quantite: number;
  detail: string | null;
};

type Mouvement = {
  id: string;
  type: TypeMouvement;
  quantite: number;
  prix_achat: number | null;
  observation: string | null;
  created_at: string;
  fournisseur: string | null;
};
type Vendu = { id: string; quantite: number; date_vente: string; created_at: string; code_vente: string };

const LIBELLES: Record<TypeMouvement, string> = {
  reception: "Reçu",
  casse: "Cassé",
  perte: "Perdu",
  comptage: "Recompté",
};

export function historique(
  mouvements: Mouvement[],
  vendus: Vendu[],
  depart?: { id: string; quantite_initiale: number | null; created_at: string },
): EntreeHistorique[] {
  const entrees: EntreeHistorique[] = [
    ...mouvements.map((m) => ({
      id: m.id,
      date: m.created_at.slice(0, 10),
      moment: m.created_at,
      libelle: LIBELLES[m.type],
      quantite: m.quantite,
      detail:
        [m.fournisseur, m.prix_achat ? `${m.prix_achat.toLocaleString("fr-FR")} F l'unité` : null, m.observation]
          .filter(Boolean)
          .join(" · ") || null,
    })),
    // Une vente est classée à sa date, même saisie après coup.
    ...vendus.map((v) => ({
      id: v.id,
      date: v.date_vente,
      moment: v.created_at,
      libelle: "Vendu",
      quantite: -v.quantite,
      detail: v.code_vente,
    })),
  ];
  if (depart && depart.quantite_initiale) {
    entrees.push({
      id: `depart-${depart.id}`,
      date: depart.created_at.slice(0, 10),
      moment: depart.created_at,
      libelle: "Quantité de départ",
      quantite: depart.quantite_initiale,
      detail: null,
    });
  }
  return entrees.sort((a, b) => b.date.localeCompare(a.date) || b.moment.localeCompare(a.moment));
}
