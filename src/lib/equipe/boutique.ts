import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { DOMAINE_EMPLOYE, type Boutique, type Droit } from "@/lib/equipe/droits";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

/** La boutique dans laquelle agit ce compte : la sienne, ou celle qui l'emploie. */
export async function lireBoutique(supabase: SupabaseClient<Database>, user: User): Promise<Boutique> {
  const { data, error } = await supabase
    .from("equipe_boutique")
    .select("commercant_id, droits, actif")
    .eq("user_id", user.id)
    .maybeSingle();
  // En cas de doute, aucun droit : ne jamais traiter un employé en propriétaire.
  if (error) return { id: user.id, proprietaire: false, droits: [], actif: false };
  if (data) return { id: data.commercant_id, proprietaire: false, droits: data.droits as Droit[], actif: data.actif };
  // Un compte employé sans équipe est un accès supprimé.
  return { id: user.id, proprietaire: true, droits: [], actif: !user.email?.endsWith(DOMAINE_EMPLOYE) };
}

export const getBoutique = cache(async (): Promise<Boutique | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ? lireBoutique(supabase, user) : null;
});
