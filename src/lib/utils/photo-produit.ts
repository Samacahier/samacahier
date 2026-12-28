import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

// Photos des produits (évolution n°2) : bucket public « produits », chemin
// {id du commerçant}/{horodatage}.{ext} (exigé par les règles d'accès).

const BUCKET = "produits";
const COTE_MAX = 800;

// Réduit la photo avant l'envoi (≈ 800 px, WebP) : une photo de téléphone
// passe de 3–5 Mo à ~100 Ko, moins de données mobiles pour le commerçant et
// un catalogue qui s'affiche vite. Si le navigateur ne sait pas décoder le
// format (ex. HEIC hors Safari), on envoie le fichier d'origine.
export async function reduirePhoto(fichier: File): Promise<Blob> {
  try {
    const image = await createImageBitmap(fichier);
    const echelle = Math.min(1, COTE_MAX / Math.max(image.width, image.height));
    const largeur = Math.round(image.width * echelle);
    const hauteur = Math.round(image.height * echelle);
    const canvas = document.createElement("canvas");
    canvas.width = largeur;
    canvas.height = hauteur;
    const contexte = canvas.getContext("2d");
    if (!contexte) return fichier;
    contexte.drawImage(image, 0, 0, largeur, hauteur);
    image.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.82),
    );
    return blob && blob.size < fichier.size ? blob : fichier;
  } catch {
    return fichier;
  }
}

function extension(type: string): string {
  return { "image/webp": "webp", "image/png": "png", "image/gif": "gif", "image/heic": "heic", "image/heif": "heif" }[type] ?? "jpg";
}

export async function envoyerPhotoProduit(
  supabase: SupabaseClient<Database>,
  idCommercant: string,
  photo: Blob,
): Promise<{ url: string | null; error: string | null }> {
  const chemin = `${idCommercant}/${Date.now()}.${extension(photo.type)}`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(chemin, photo, { contentType: photo.type, cacheControl: "31536000" });
  if (error) return { url: null, error: "La photo n'a pas pu être envoyée. Réessayez." };
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(chemin);
  return { url: data.publicUrl, error: null };
}

// Retrouve le chemin du fichier à partir de son URL publique.
export function cheminPhoto(url: string | null | undefined): string | null {
  if (!url) return null;
  const repere = `/storage/v1/object/public/${BUCKET}/`;
  const position = url.indexOf(repere);
  return position === -1 ? null : decodeURIComponent(url.slice(position + repere.length));
}

// Supprime l'ancien fichier (sans bloquer si l'opération échoue : au pire un
// fichier orphelin reste dans le stockage).
export async function supprimerPhotoProduit(
  supabase: SupabaseClient<Database>,
  url: string | null | undefined,
): Promise<void> {
  const chemin = cheminPhoto(url);
  if (chemin) await supabase.storage.from(BUCKET).remove([chemin]);
}
