import { createClient } from "@/lib/supabase/server";
import type { RoleEquipe } from "@/lib/admin/permissions";

export type MembreEquipe = { userId: string; nom: string; role: RoleEquipe; actif: boolean };

// Lecture soumise à la RLS : equipe_admin n'est lisible en entier qu'avec
// equipe.gerer, profiles qu'avec boutiques.voir. Sans ces droits : liste vide.
export async function listerEquipe(): Promise<MembreEquipe[]> {
  const supabase = await createClient();
  const { data: membres } = await supabase
    .from("equipe_admin")
    .select("user_id, role, actif")
    .order("created_at", { ascending: true });
  if (!membres?.length) return [];

  const { data: profils } = await supabase
    .from("profiles")
    .select("id, nom")
    .in("id", membres.map((m) => m.user_id));
  const noms = new Map((profils ?? []).map((p) => [p.id, p.nom]));

  return membres.map((m) => ({
    userId: m.user_id,
    nom: noms.get(m.user_id) || "Sans nom",
    role: m.role as RoleEquipe,
    actif: m.actif,
  }));
}
