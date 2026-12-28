// Recherche globale de l'admin : logique pure (sans accès base), utilisée par la
// barre du haut et par son action serveur.

export const LONGUEUR_MIN_RECHERCHE = 2;
export const LONGUEUR_MAX_RECHERCHE = 100;
export const MAX_RESULTATS = 8;

const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ResultatRecherche = {
  id: string;
  nom: string;
  telephone: string | null;
  actif: boolean;
};

// Texte saisi ramené à une chaîne propre : espaces réduits, longueur bornée.
// Une valeur qui n'est pas du texte (appel direct de l'action) donne "".
export function nettoyerRecherche(valeur: unknown): string {
  if (typeof valeur !== "string") return "";
  return valeur.replace(/\s+/g, " ").trim().slice(0, LONGUEUR_MAX_RECHERCHE);
}

export function estIdentifiant(valeur: string): boolean {
  return FORMAT_UUID.test(valeur);
}
