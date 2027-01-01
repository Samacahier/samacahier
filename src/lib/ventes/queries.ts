"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { VenteAvecLignes } from "@/types/database";
import type { LignePanier } from "@/lib/ventes/panier";
import { messageErreur } from "@/lib/utils/erreurs";

export type VenteFormInput = {
  statut: "paye" | "credit" | "impaye";
  mode_paiement: string;
  date_vente: string;
  client_id: string | null;
  remise: number;
  montant_encaisse: number;
  lignes: LignePanier[];
};

export type VentesPage = { ventes: VenteAvecLignes[]; total: number };

// Liste paginée côté base (page de `taille` lignes, la plus récente d'abord).
// Remplace le chargement de toute la liste : plus rapide sur mobile, et plus
// de troncature silencieuse à 1000 lignes.
export async function listVentesPage(
  commercantId: string,
  page: number,
  taille: number,
): Promise<VentesPage> {
  const supabase = await createClient();
  const debut = (page - 1) * taille;

  const { data, error, count } = await supabase
    .from("ventes")
    .select("*, vente_lignes(*), creances(montant, montant_rembourse, statut)", { count: "exact" })
    .eq("commercant_id", commercantId)
    .order("date_vente", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id")
    .range(debut, debut + taille - 1);

  if (error) throw new Error(error.message);
  return { ventes: data ?? [], total: count ?? 0 };
}

export async function getVenteById(id: string): Promise<VenteAvecLignes | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ventes")
    .select("*, vente_lignes(*), creances(montant, montant_rembourse, statut)")
    .eq("id", id)
    .single();

  if (error) return null;
  return data;
}

// La vente, ses lignes, le stock, la caisse et la créance changent d'un seul
// bloc dans la base (enregistrer_vente / supprimer_vente).
function revaliderVentes() {
  revalidatePath("/ventes");
  revalidatePath("/caisse");
  revalidatePath("/stocks");
}

// P0001 : refus écrit pour le commerçant par les fonctions de la base.
function messageVente(erreur: { code?: string; message: string }) {
  return erreur.code === "P0001" ? erreur.message : messageErreur(erreur, "ventes");
}

async function enregistrerVente(
  id: string | null,
  { lignes, ...vente }: VenteFormInput,
): Promise<{ error: string | null; vente?: VenteAvecLignes }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("enregistrer_vente", {
    p_vente: vente,
    p_lignes: lignes,
    p_vente_id: id,
  });

  if (error) return { error: messageVente(error) };

  revaliderVentes();
  const complete = await getVenteById(data.id);
  // La vente est enregistrée même si sa relecture échoue : pas d'erreur, sinon
  // le commerçant la saisirait une seconde fois.
  return { error: null, vente: complete ?? { ...data, vente_lignes: [] } };
}

export async function createVente(input: VenteFormInput) {
  return enregistrerVente(null, input);
}

export async function updateVente(id: string, input: VenteFormInput) {
  return enregistrerVente(id, input);
}

export async function deleteVente(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("supprimer_vente", { p_vente_id: id });

  if (error) return { error: messageVente(error) };

  revaliderVentes();
  return { error: null };
}
