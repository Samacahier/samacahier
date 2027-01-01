"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { Database, Depense } from "@/types/database";
import { messageErreur } from "@/lib/utils/erreurs";

type DepenseInsert = Database["public"]["Tables"]["depenses"]["Insert"];

export type DepenseFormInput = Omit<
  DepenseInsert,
  "id" | "commercant_id" | "created_at"
>;

export type DepensesPage = { depenses: Depense[]; total: number };

// Liste paginée côté base (page de `taille` lignes, la plus récente d'abord).
// Remplace le chargement de toute la liste : plus rapide sur mobile, et plus
// de troncature silencieuse à 1000 lignes.
export async function listDepensesPage(
  commercantId: string,
  page: number,
  taille: number,
): Promise<DepensesPage> {
  const supabase = await createClient();
  const debut = (page - 1) * taille;

  const { data, error, count } = await supabase
    .from("depenses")
    .select("*", { count: "exact" })
    .eq("commercant_id", commercantId)
    .order("date_depense", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id")
    .range(debut, debut + taille - 1);

  if (error) throw new Error(error.message);
  return { depenses: data ?? [], total: count ?? 0 };
}

// La dépense et sa sortie de la poche choisie (source) sont écrites par la base,
// d'un seul bloc.
async function enregistrer(input: Partial<DepenseFormInput>, id: string | null) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("enregistrer_depense", { p_depense: input, p_id: id });

  // P0001 : refus écrit pour le commerçant par la base.
  if (error) return { error: error.code === "P0001" ? error.message : messageErreur(error, "depenses") };

  revalidatePath("/depenses");
  revalidatePath("/caisse");
  return { error: null };
}

export async function createDepense(input: DepenseFormInput) {
  return enregistrer(input, null);
}

// Le formulaire envoie tous les champs : un champ absent serait vidé.
export async function updateDepense(id: string, input: DepenseFormInput) {
  return enregistrer(input, id);
}

export async function deleteDepense(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("depenses").delete().eq("id", id);

  if (error) return { error: messageErreur(error, "depenses") };

  revalidatePath("/depenses");
  revalidatePath("/caisse");
  return { error: null };
}
