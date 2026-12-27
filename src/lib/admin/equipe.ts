// Réponse brute de la RPC role_equipe -> « membre actif de l'équipe ».
// Fail-closed : une erreur ou une valeur inattendue vaut « non ».
export function estMembreEquipe(data: unknown, error: unknown): boolean {
  return !error && typeof data === "string" && data.length > 0;
}
