import { createClient } from "@/lib/supabase/server";
import { journaliser } from "@/lib/admin/audit";

export type RoleEquipe = "super_admin" | "support" | "analyste";

const ROLES: readonly string[] = ["super_admin", "support", "analyste"];

// Rôle actif de l'utilisateur connecté dans l'équipe, ou null.
export async function getRoleEquipe(): Promise<RoleEquipe | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("role_equipe");
  if (error || !data || !ROLES.includes(data)) return null;
  return data as RoleEquipe;
}

// Pour choisir l'affichage d'une page (lecture) : pas de journalisation. Les
// fonctions SQL appelées par la page revérifient la permission.
export async function aPermission(permission: string): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("a_permission", { p: permission });
  return !error && data === true;
}

// Seule source de décision : la fonction SQL a_permission. Un refus d'un
// membre de l'équipe est journalisé ici (et non en SQL : une fonction qui lève
// une exception annule sa propre écriture dans le journal). Un appelant hors
// équipe n'est pas journalisé : journaliser_admin le rejetterait.
export async function exigerPermission(
  permission: string,
  cible?: { type: string; id: string },
  motif?: string,
): Promise<{ adminId: string } | { error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Non authentifié." };

  const { data: autorise, error } = await supabase.rpc("a_permission", { p: permission });
  if (error) return { error: "Vérification des droits impossible." };
  if (autorise === true) return { adminId: user.id };

  const { data: role } = await supabase.rpc("role_equipe");
  if (role) {
    await journaliser({
      action: "refus_permission",
      cibleType: cible?.type,
      cibleId: cible?.id,
      resultat: "refus",
      detail: permission,
      motif,
    });
  }
  return { error: "Action non autorisée pour votre rôle." };
}
