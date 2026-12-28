"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { journaliser } from "@/lib/admin/audit";
import { exigerPermission, type RoleEquipe } from "@/lib/admin/permissions";
import { ROLES_EQUIPE, messageErreurEquipe } from "@/lib/admin/equipe";

const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Change le rôle / l'état d'un membre via la RPC (la base refuse de vider les
// super admins). Le journal ne contient ni e-mail ni nom : uniquement l'id.
export async function definirRoleEquipe(userId: string, role: RoleEquipe, actif: boolean) {
  const cible = { type: "equipe", id: userId };
  const droit = await exigerPermission("equipe.gerer", cible);
  if ("error" in droit) return { error: droit.error };
  if (!FORMAT_UUID.test(userId) || !ROLES_EQUIPE.includes(role) || typeof actif !== "boolean") {
    return { error: "Demande invalide." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("definir_role_equipe", {
    p_user: userId,
    p_role: role,
    p_actif: actif,
  });
  const detail = `role=${role} actif=${actif}`;
  if (error) {
    await journaliser({
      action: "definir_role_equipe",
      cibleType: cible.type,
      cibleId: userId,
      resultat: error.code === "42501" ? "refus" : "erreur",
      detail: `${detail} code=${error.code}`,
    });
    return { error: messageErreurEquipe(error.code) };
  }

  // Le succès est journalisé par definir_role_equipe, dans la même transaction.
  revalidatePath("/admin/equipe");
  return { error: null };
}

// Recherche côté serveur d'un compte déjà inscrit. Aucune liste n'est
// renvoyée au navigateur ; l'API Auth n'offre pas de recherche par e-mail,
// on parcourt donc les pages côté serveur.
async function trouverIdParEmail(email: string): Promise<string | null | "erreur"> {
  const cherche = email.trim().toLowerCase();
  try {
    // createAdminClient lève une exception si la clé serveur est absente : c'est
    // une panne de configuration, pas un plantage de la page.
    const admin = createAdminClient();
    for (let page = 1; page <= 50; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) return "erreur";
      const trouve = data.users.find((u) => u.email?.toLowerCase() === cherche);
      if (trouve) return trouve.id;
      if (data.users.length < 1000) return null;
    }
    return null;
  } catch {
    return "erreur";
  }
}

// Ajoute à l'équipe un compte existant (pas de création de compte ici).
export async function ajouterMembreEquipe(email: string, role: RoleEquipe) {
  const droit = await exigerPermission("equipe.gerer", { type: "equipe", id: "ajout" });
  if ("error" in droit) return { error: droit.error };
  if (typeof email !== "string" || !email.includes("@") || email.length > 254) {
    return { error: "Adresse e-mail invalide." };
  }

  const id = await trouverIdParEmail(email);
  if (id === "erreur") return { error: "Recherche du compte impossible. Réessayez." };
  if (!id) {
    return { error: "Aucun compte inscrit avec cette adresse. La personne doit d'abord créer son compte." };
  }
  return definirRoleEquipe(id, role, true);
}
