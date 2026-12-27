"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigerPermission } from "@/lib/admin/permissions";
import { messageErreur } from "@/lib/utils/erreurs";

export type EtatMaintenance = {
  active: boolean;
  message: string | null;
  updatedAt: string | null;
};

export async function getEtatMaintenance(): Promise<EtatMaintenance> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("parametres_plateforme")
    .select("maintenance_active, maintenance_message, updated_at")
    .eq("id", 1)
    .maybeSingle();

  return {
    active: data?.maintenance_active ?? false,
    message: data?.maintenance_message ?? null,
    updatedAt: data?.updated_at ?? null,
  };
}

// Active / désactive le mode maintenance (Super Admin uniquement). La
// fonction SQL admin_definir_maintenance revérifie la permission et
// journalise le succès ; la vérification ici donne un message clair et
// journalise le refus.
export async function definirMaintenance(active: boolean, message: string | null) {
  const droit = await exigerPermission("equipe.gerer", { type: "plateforme", id: "maintenance" });
  if ("error" in droit) return { error: droit.error };
  if (typeof active !== "boolean") return { error: "Demande invalide." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_definir_maintenance", {
    p_actif: active,
    p_message: typeof message === "string" ? message.trim() || null : null,
  });
  if (error) return { error: messageErreur(error, "admin") };

  revalidatePath("/admin/vue-ensemble");
  return { error: null };
}
