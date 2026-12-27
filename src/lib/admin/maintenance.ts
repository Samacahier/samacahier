"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { journaliser } from "@/lib/admin/audit";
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

// Active / désactive le mode maintenance (Super Admin uniquement : la RLS
// l'impose aussi ; la vérification ici donne un message clair et journalise
// le refus).
export async function definirMaintenance(active: boolean, message: string | null) {
  const droit = await exigerPermission("equipe.gerer", { type: "plateforme", id: "maintenance" });
  if ("error" in droit) return { error: droit.error };

  const supabase = await createClient();

  const messageNettoye = message?.trim() || null;

  const { error } = await supabase
    .from("parametres_plateforme")
    .update({
      maintenance_active: active,
      maintenance_message: messageNettoye,
      updated_at: new Date().toISOString(),
      updated_by: droit.adminId,
    })
    .eq("id", 1);

  if (error) return { error: messageErreur(error, "admin") };

  await journaliser({
    action: active ? "maintenance_activee" : "maintenance_desactivee",
    cibleType: "plateforme",
    resultat: "succes",
    detail: active
      ? `Mode maintenance activé${messageNettoye ? ` — « ${messageNettoye} »` : ""}`
      : "Mode maintenance désactivé",
  });

  revalidatePath("/admin/vue-ensemble");
  return { error: null };
}
