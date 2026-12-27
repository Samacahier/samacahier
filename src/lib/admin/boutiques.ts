// Statuts du filtre de la liste « Boutiques » (mêmes valeurs que la fonction
// SQL admin_boutiques).
export const STATUTS_BOUTIQUE = ["tous", "active", "suspendue", "jamais_vendu", "inactive_14j"] as const;
export type StatutBoutique = (typeof STATUTS_BOUTIQUE)[number];

export const LIBELLES_STATUT: Record<StatutBoutique, string> = {
  tous: "Toutes les boutiques",
  active: "Actives (14 jours)",
  suspendue: "Suspendues",
  jamais_vendu: "Jamais vendu",
  inactive_14j: "Inactives depuis 14 jours",
};

export function lireStatut(valeur: string | undefined): StatutBoutique {
  return (STATUTS_BOUTIQUE as readonly string[]).includes(valeur ?? "")
    ? (valeur as StatutBoutique)
    : "tous";
}
