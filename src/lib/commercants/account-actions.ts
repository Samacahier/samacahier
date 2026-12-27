"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

// Suppression de compte par le commerçant lui-même (Paramètres > zone de
// danger). Cascade native vérifiée en base : auth.users -> profiles ->
// commercants -> ventes/depenses/stocks/creances/caisse/clients/
// fournisseurs sont toutes en ON DELETE CASCADE, donc un seul appel à
// l'API admin suffit — pas de suppressions explicites table par table.
export async function deleteMyAccount() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: "Non authentifié." };

  const admin = createAdminClient();

  // Écrit via le client service_role : journaliser_admin est réservée à
  // l'équipe admin, or c'est un commerçant qui se supprime lui-même. Le
  // journal étant inaltérable, seul ce chemin propriétaire peut y insérer.
  // admin_id = son propre id (ON DELETE SET NULL : la ligne survit).
  await admin.from("admin_logs").insert({
    admin_id: user.id,
    action: "suppression_compte",
    commercant_id: user.id,
    cible_type: "boutique",
    cible_id: user.id,
    resultat: "succes",
    detail: "Suppression de compte par le commerçant lui-même",
  });

  const { error } = await admin.auth.admin.deleteUser(user.id);

  return { error: error?.message ?? null };
}
