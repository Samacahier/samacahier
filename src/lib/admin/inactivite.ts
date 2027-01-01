"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigerPermission } from "@/lib/admin/permissions";
import { messageErreur } from "@/lib/utils/erreurs";

export async function getJoursInactivite(): Promise<number> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("parametres_plateforme")
    .select("jours_inactivite")
    .eq("id", 1)
    .maybeSingle();
  return data?.jours_inactivite ?? 14;
}

export async function definirJoursInactivite(jours: number) {
  const droit = await exigerPermission("equipe.gerer", { type: "plateforme", id: "inactivite" });
  if ("error" in droit) return { error: droit.error };
  if (!Number.isInteger(jours) || jours < 1 || jours > 365) {
    return { error: "La durée doit être entre 1 et 365 jours." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_definir_inactivite", { p_jours: jours });
  if (error) return { error: messageErreur(error, "admin") };

  revalidatePath("/admin", "layout");
  return { error: null };
}
