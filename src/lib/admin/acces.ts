"use server";

import { createClient } from "@/lib/supabase/server";
import { exigerPermission } from "@/lib/admin/permissions";
import { MESSAGE_MOTIF_REQUIS, motifValide, nettoyerMotif } from "@/lib/admin/motif";

// Ouvre pour 30 minutes l'accès aux données privées d'une boutique (ventes,
// clients, crédits, soldes). La fonction SQL ouvrir_acces_boutique revérifie
// permission et motif, ferme l'autorisation en cours du membre et journalise
// l'ouverture avec son motif.
export async function ouvrirAcces(
  commercantId: string,
  motif: string,
): Promise<{ expireLe: string } | { error: string }> {
  const motifNet = nettoyerMotif(motif);
  const droit = await exigerPermission(
    "donnees_privees.ouvrir",
    { type: "boutique", id: commercantId },
    motifNet,
  );
  if ("error" in droit) return { error: droit.error };
  if (!motifValide(motifNet)) return { error: MESSAGE_MOTIF_REQUIS };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("ouvrir_acces_boutique", {
    p_commercant: commercantId,
    p_motif: motifNet,
  });
  if (error) {
    if (error.code === "22023") return { error: MESSAGE_MOTIF_REQUIS };
    if (error.code === "P0002") return { error: "Boutique introuvable." };
    return { error: "Impossible d'ouvrir l'accès." };
  }
  if (typeof data !== "string") return { error: "Impossible d'ouvrir l'accès." };
  return { expireLe: data };
}
