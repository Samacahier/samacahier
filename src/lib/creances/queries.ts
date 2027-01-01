"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { lireTout } from "@/lib/utils/lire-tout";
import type { Database, Creance } from "@/types/database";
import { messageErreur } from "@/lib/utils/erreurs";
import { lireBoutique } from "@/lib/equipe/boutique";

type CreanceInsert = Database["public"]["Tables"]["creances"]["Insert"];

export type CreanceFormInput = Omit<
  CreanceInsert,
  "id" | "commercant_id" | "created_at"
>;

export async function listCreances(commercantId: string): Promise<Creance[]> {
  const supabase = await createClient();
  // lireTout : au-delà de 1000 lignes, l'API tronquait la liste en silence.
  const { data, error } = await lireTout((d, f) =>
    supabase
      .from("creances")
      .select("*")
      .eq("commercant_id", commercantId)
      .order("created_at", { ascending: false })
      .order("id")
      .range(d, f),
  );

  if (error) throw new Error(error.message);
  return data;
}

export async function createCreance(input: CreanceFormInput) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: "Non authentifié." };

  const { error } = await supabase
    .from("creances")
    .insert({ ...input, montant_rembourse: 0, commercant_id: (await lireBoutique(supabase, user)).id });

  if (error) return { error: messageErreur(error, "creances") };

  revalidatePath("/creances");
  return { error: null };
}

export async function updateCreance(id: string, input: Partial<CreanceFormInput>) {
  const supabase = await createClient();
  const { error } = await supabase.from("creances").update(input).eq("id", id);

  if (error) return { error: messageErreur(error, "creances") };

  revalidatePath("/creances");
  return { error: null };
}

export async function deleteCreance(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("creances").delete().eq("id", id);

  if (error) return { error: messageErreur(error, "creances") };

  revalidatePath("/creances");
  return { error: null };
}

export async function encaisserCreance(
  id: string,
  paiement: { montant: number; mode: string; date: string },
): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("encaisser_creance", {
    p_creance_id: id,
    p_montant: paiement.montant,
    p_mode: paiement.mode,
    p_date: paiement.date,
  });

  // P0001 : refus écrit pour le commerçant par la base.
  if (error) return { error: error.code === "P0001" ? error.message : messageErreur(error, "creances") };

  revalidatePath("/caisse");
  revalidatePath("/dashboard");
  revalidatePath("/rapports");
  revalidatePath("/clients", "layout");
  return { error: null };
}
