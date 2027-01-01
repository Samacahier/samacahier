"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { messageErreur } from "@/lib/utils/erreurs";
import type { Pack } from "@/types/database";

// P0001 : refus écrit pour le commerçant par la base.
const refus = (error: { code?: string; message: string }) =>
  error.code === "P0001" ? error.message : messageErreur(error, "packs");

function actualiser() {
  for (const chemin of ["/stocks", "/ventes", "/documents", "/dashboard"]) revalidatePath(chemin, "layout");
}

export async function listPacks(commercantId: string): Promise<Pack[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("packs")
    .select("id, nom, prix, actif, pack_composants(produit_id, quantite, stocks:produits_boutique(nom_article))")
    .eq("commercant_id", commercantId)
    .order("nom");
  if (error) throw new Error(error.message);

  const lignes = data as unknown as (Omit<Pack, "composants"> & {
    pack_composants: { produit_id: string; quantite: number; stocks: { nom_article: string } }[];
  })[];
  return lignes.map(({ pack_composants, ...pack }) => ({
    ...pack,
    composants: pack_composants.map(({ produit_id, quantite, stocks }) => ({ produit_id, quantite, nom: stocks.nom_article })),
  }));
}

export async function enregistrerPack(
  id: string | null,
  pack: { nom: string; prix: number },
  composants: { produit_id: string; quantite: number }[],
): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("enregistrer_pack", { p_pack: pack, p_composants: composants, p_pack_id: id });
  if (error) return { error: refus(error) };
  actualiser();
  return { error: null };
}

export async function activerPack(id: string, actif: boolean): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { error } = await supabase.from("packs").update({ actif }).eq("id", id);
  if (error) return { error: refus(error) };
  actualiser();
  return { error: null };
}

export async function supprimerPack(id: string): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { error } = await supabase.from("packs").delete().eq("id", id);
  if (error) return { error: refus(error) };
  actualiser();
  return { error: null };
}
