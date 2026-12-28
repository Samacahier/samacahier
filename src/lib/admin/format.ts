// Montant affiché dans l'espace admin. null = montant masqué (pas
// d'autorisation motivée en cours) : « — », jamais « 0 FCFA ».
export function montantOuTiret(montant: number | null): string {
  return montant === null ? "—" : `${montant.toLocaleString("fr-FR")} FCFA`;
}
