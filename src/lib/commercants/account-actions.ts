"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireBoutique } from "@/lib/equipe/boutique";
import { viderDossier } from "@/lib/commercants/vider-dossier";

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

  const boutique = await lireBoutique(supabase, user);
  if (!boutique.proprietaire) return { error: "Demandez au propriétaire de la boutique de supprimer votre accès." };

  const { data: employes, error: erreurEmployes } = await supabase
    .from("equipe_boutique")
    .select("user_id")
    .eq("commercant_id", user.id);
  if (erreurEmployes) return { error: "Vérification de l'équipe impossible. Réessayez." };

  const admin = createAdminClient();
  // Les fichiers d'abord : une fois le compte supprimé, plus personne ne pourrait relancer.
  for (const bucket of ["produits", "logos"]) {
    if (!(await viderDossier(admin.storage.from(bucket), user.id))) {
      return { error: "Impossible d'effacer vos photos. Le compte n'a pas été supprimé : réessayez." };
    }
  }
  for (const employe of employes) {
    const { error: erreurEmploye } = await admin.auth.admin.deleteUser(employe.user_id);
    if (erreurEmploye) return { error: erreurEmploye.message };
  }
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
