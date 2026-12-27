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

  // Un membre de l'équipe qui se supprimerait effacerait son nom de ses
  // lignes du journal (ON DELETE SET NULL) et contournerait la garde du
  // dernier super admin. La RLS lui laisse lire sa propre ligne ; en cas
  // d'erreur de lecture, on refuse.
  const { data: membre, error: erreurEquipe } = await supabase
    .from("equipe_admin")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (erreurEquipe) return { error: "Vérification du compte impossible. Réessayez." };
  if (membre) return { error: "Les comptes de l'équipe se suppriment par SQL." };

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return { error: error.message };

  // Écrit via le client service_role : journaliser_admin est réservée à
  // l'équipe admin, or c'est un commerçant qui se supprime lui-même. Le
  // journal étant inaltérable, seul ce chemin propriétaire peut y insérer.
  // Écrit après la suppression réussie : admin_id et commercant_id ne
  // peuvent plus pointer vers le compte supprimé, seul cible_id le garde.
  const { error: erreurJournal } = await admin.from("admin_logs").insert({
    admin_id: null,
    action: "suppression_compte",
    commercant_id: null,
    cible_type: "boutique",
    cible_id: user.id,
    resultat: "succes",
    detail: "Suppression de compte par le commerçant lui-même",
  });
  if (erreurJournal) console.error("[audit] journalisation échouée :", erreurJournal.code);

  return { error: null };
}
