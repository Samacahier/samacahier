// Statuts du filtre de la liste « Boutiques » (mêmes valeurs que la fonction
// SQL admin_boutiques).
export const STATUTS_BOUTIQUE = ["tous", "active", "suspendue", "jamais_vendu", "inactive_14j"] as const;
export type StatutBoutique = (typeof STATUTS_BOUTIQUE)[number];

export function libellesStatut(jours: number): Record<StatutBoutique, string> {
  const duree = `${jours} jour${jours > 1 ? "s" : ""}`;
  return {
    tous: "Toutes les boutiques",
    active: `Actives (${duree})`,
    suspendue: "Suspendues",
    jamais_vendu: "Jamais vendu",
    inactive_14j: `Inactives depuis ${duree}`,
  };
}

export function lireStatut(valeur: string | undefined): StatutBoutique {
  return (STATUTS_BOUTIQUE as readonly string[]).includes(valeur ?? "")
    ? (valeur as StatutBoutique)
    : "tous";
}
