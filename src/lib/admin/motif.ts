export const MOTIF_LONGUEUR_MIN = 5;
export const MOTIF_LONGUEUR_MAX = 500;

// Les espaces, tabulations et retours à la ligne ne comptent pas : « a  b\n c »
// ne doit pas passer pour un motif de 5 caractères. Même règle que motif_valide() en SQL.
export function motifValide(motif: string | null | undefined): boolean {
  return (
    typeof motif === "string" &&
    motif.length <= MOTIF_LONGUEUR_MAX &&
    motif.replace(/\s+/g, "").length >= MOTIF_LONGUEUR_MIN
  );
}

export const MESSAGE_MOTIF_REQUIS = `Indiquez un motif (au moins ${MOTIF_LONGUEUR_MIN} caractères, ${MOTIF_LONGUEUR_MAX} au plus).`;

// Les arguments d'une server action viennent du navigateur : rien ne garantit le type.
export function nettoyerMotif(motif: unknown): string {
  return typeof motif === "string" ? motif.trim() : "";
}
