// Règles des images envoyées (logo du commerce, avatar admin) — alignées sur
// la limite des buckets Supabase (migration 20261110100000) pour afficher un
// message clair AVANT l'envoi, au lieu d'un refus silencieux.
export const TYPES_IMAGE_ACCEPTES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
];
export const ACCEPT_IMAGE = TYPES_IMAGE_ACCEPTES.join(",");
const TAILLE_MAX = 5 * 1024 * 1024;

export function validerImage(fichier: File): string | null {
  if (!TYPES_IMAGE_ACCEPTES.includes(fichier.type)) {
    return "Format d'image non accepté. Utilisez une photo JPG, PNG ou WebP.";
  }
  if (fichier.size > TAILLE_MAX) {
    return "Image trop lourde (5 Mo maximum). Choisissez une photo plus légère.";
  }
  return null;
}

// Chemin de stockage : dossier = id du compte (exigé par les règles d'accès),
// nom de fichier nettoyé (le nom d'origine pouvait contenir des caractères
// spéciaux et apparaissait tel quel dans l'URL publique).
export function cheminImage(idCompte: string, fichier: File): string {
  const extension = (fichier.name.split(".").pop() ?? "img").toLowerCase().replace(/[^a-z0-9]/g, "");
  return `${idCompte}/${Date.now()}.${extension || "img"}`;
}
