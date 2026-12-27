// Réponse brute de la RPC role_equipe -> « membre actif de l'équipe ».
// Fail-closed : une erreur ou une valeur inattendue vaut « non ».
export function estMembreEquipe(data: unknown, error: unknown): boolean {
  return !error && typeof data === "string" && data.length > 0;
}

export const ROLES_EQUIPE = ["super_admin", "support", "analyste"] as const;

export const LIBELLES_ROLE: Record<(typeof ROLES_EQUIPE)[number], string> = {
  super_admin: "Super Admin",
  support: "Support",
  analyste: "Analyste",
};

// Code d'erreur de la RPC definir_role_equipe -> message clair en français.
export function messageErreurEquipe(code: string | undefined): string {
  switch (code) {
    case "P0001":
      return "Il doit rester au moins un Super Admin actif.";
    case "42501":
      return "Action non autorisée pour votre rôle.";
    case "22023":
      return "Rôle invalide.";
    case "23503":
      return "Ce compte n'existe pas.";
    default:
      return "Modification impossible pour le moment. Réessayez.";
  }
}
