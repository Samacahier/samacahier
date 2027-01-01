"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { lireTout } from "@/lib/utils/lire-tout";
import { messageErreur } from "@/lib/utils/erreurs";
import type { LignePanier } from "@/lib/ventes/panier";
import type { ModePaiementVente, Vente } from "@/types/database";

type Retour = { error: string | null; id?: string };

// P0001 : refus écrit pour le commerçant par la base.
const refus = (error: { code?: string; message: string }) =>
  error.code === "P0001" ? error.message : messageErreur(error, "documents");

function actualiser() {
  for (const chemin of ["/documents", "/ventes", "/stocks", "/caisse", "/clients", "/dashboard", "/rapports"]) {
    revalidatePath(chemin, "layout");
  }
}

export async function listDocuments(commercantId: string) {
  const supabase = await createClient();
  const { data, error } = await lireTout((d, f) =>
    supabase
      .from("documents")
      .select("*")
      .eq("commercant_id", commercantId)
      .order("created_at", { ascending: false })
      .order("id")
      .range(d, f),
  );
  if (error) throw new Error(error.message);
  return data;
}

export async function getDocument(commercantId: string, id: string) {
  const supabase = await createClient();
  const { data: document, error } = await supabase
    .from("documents")
    .select("*")
    .eq("commercant_id", commercantId)
    .eq("id", id)
    .maybeSingle();
  // 22P02 : l'adresse ne contient pas un identifiant valide.
  if (error && error.code !== "22P02") throw new Error(error.message);
  if (!document) return null;

  const [vente, credit, facture] = await Promise.all([
    document.vente_id
      ? supabase.from("ventes").select("statut, montant_encaisse").eq("id", document.vente_id).maybeSingle()
      : null,
    document.vente_id
      ? supabase.from("creances").select("montant, montant_rembourse, statut").eq("vente_id", document.vente_id).maybeSingle()
      : null,
    document.type === "devis"
      ? supabase.from("documents").select("id, numero").eq("devis_id", id).eq("type", "facture").eq("annulee", false).maybeSingle()
      : null,
  ]);

  return { document, vente: vente?.data ?? null, credit: credit?.data ?? null, facture: facture?.data ?? null };
}

export async function creerDevis(input: {
  client_id: string | null;
  client_nom: string;
  client_telephone: string | null;
  remise: number;
  validite_jours: number;
  observations: string;
  lignes: LignePanier[];
}): Promise<Retour> {
  const supabase = await createClient();
  const { lignes, ...doc } = input;
  const { data, error } = await supabase.rpc("creer_devis", { p_doc: doc, p_lignes: lignes });
  if (error) return { error: refus(error) };
  revalidatePath("/documents");
  return { error: null, id: data.id };
}

export async function facturerVente(venteId: string): Promise<Retour> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("facturer_vente", { p_vente_id: venteId });
  if (error) return { error: refus(error) };
  revalidatePath("/documents");
  return { error: null, id: data.id };
}

export async function convertirDevis(
  devisId: string,
  paiement: { statut: Vente["statut"]; mode_paiement: ModePaiementVente; montant_encaisse: number; client_id: string | null },
): Promise<Retour> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("convertir_devis", { p_devis_id: devisId, p_paiement: paiement });
  if (error) return { error: refus(error) };
  actualiser();
  return { error: null, id: data.id };
}

export async function annulerFacture(id: string): Promise<Retour> {
  const supabase = await createClient();
  const { error } = await supabase.from("documents").update({ annulee: true }).eq("id", id).eq("type", "facture");
  if (error) return { error: refus(error) };
  actualiser();
  return { error: null };
}

export async function supprimerDevis(id: string): Promise<Retour> {
  const supabase = await createClient();
  const { error } = await supabase.from("documents").delete().eq("id", id).eq("type", "devis");
  if (error) return { error: refus(error) };
  revalidatePath("/documents");
  return { error: null };
}
