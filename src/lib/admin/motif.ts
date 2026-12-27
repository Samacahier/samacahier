export const MOTIF_LONGUEUR_MIN = 5;

// Les espaces, tabulations et retours à la ligne ne comptent pas : « a  b\n c »
// ne doit pas passer pour un motif de 5 caractères.
export function motifValide(motif: string | null | undefined): boolean {
  return typeof motif === "string" && motif.replace(/\s+/g, "").length >= MOTIF_LONGUEUR_MIN;
}

export const MESSAGE_MOTIF_REQUIS = `Indiquez un motif (au moins ${MOTIF_LONGUEUR_MIN} caractères).`;

// Les arguments d'une server action viennent du navigateur : rien ne garantit le type.
export function nettoyerMotif(motif: unknown): string {
  return typeof motif === "string" ? motif.trim() : "";
}
