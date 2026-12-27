import { createClient } from "@/lib/supabase/server";
import { getDashboardStats, type DashboardStats } from "@/lib/dashboard/queries";
import type { FicheBoutiqueSql } from "@/types/database";

// Lectures de la fiche boutique côté équipe (composants serveur seulement).

// Identité et compteurs, sans montant (admin_fiche_boutique, boutiques.voir).
export async function getFicheBoutique(id: string): Promise<FicheBoutiqueSql | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_fiche_boutique", { p_id: id });
  if (error) return null;
  return data?.[0] ?? null;
}

// Fin de l'autorisation motivée en cours du membre sur cette boutique, ou null.
export async function getExpirationAcces(id: string): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("acces_expiration", { p_commercant: id });
  if (error || typeof data !== "string") return null;
  return data;
}

export type DonneesPrivees = {
  stats: DashboardStats;
  ventes: { id: string; date: string; description: string; montant: number }[];
  clients: { id: string; nom: string; telephone: string | null }[];
  credits: { id: string; client: string; restant: number; echeance: string | null }[];
};

const NOMBRE_LIGNES = 10;

// Détail commercial : à n'appeler qu'avec une autorisation en cours. Sans
// elle, la RLS ne renvoie rien et admin_soldes_initiaux refuse (null ici).
export async function getDonneesPrivees(id: string): Promise<DonneesPrivees | null> {
  const supabase = await createClient();
  const { data: soldes, error } = await supabase.rpc("admin_soldes_initiaux", { p_id: id });
  if (error || !soldes?.[0]) return null;

  const [stats, ventes, clients, credits] = await Promise.all([
    getDashboardStats(id, {
      caisse: Number(soldes[0].solde_initial_caisse),
      poche: Number(soldes[0].solde_initial_poche),
    }),
    supabase
      .from("ventes")
      .select("id, date_vente, description, montant_total")
      .eq("commercant_id", id)
      .order("created_at", { ascending: false })
      .limit(NOMBRE_LIGNES),
    supabase
      .from("clients")
      .select("id, nom, telephone")
      .eq("commercant_id", id)
      .order("created_at", { ascending: false })
      .limit(NOMBRE_LIGNES),
    supabase
      .from("creances")
      .select("id, client_nom, montant, montant_rembourse, date_echeance")
      .eq("commercant_id", id)
      .neq("statut", "soldee")
      .order("created_at", { ascending: false })
      .limit(NOMBRE_LIGNES),
  ]);

  return {
    stats,
    ventes: (ventes.data ?? []).map((v) => ({
      id: v.id,
      date: v.date_vente,
      description: v.description,
      montant: v.montant_total,
    })),
    clients: clients.data ?? [],
    credits: (credits.data ?? []).map((c) => ({
      id: c.id,
      client: c.client_nom,
      restant: c.montant - c.montant_rembourse,
      echeance: c.date_echeance,
    })),
  };
}
