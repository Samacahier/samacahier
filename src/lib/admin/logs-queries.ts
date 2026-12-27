"use server";

import { createClient } from "@/lib/supabase/server";
import type { AdminLog } from "@/types/database";

export type LogEnrichi = AdminLog & {
  adminNom: string;
  commercantNom: string | null;
};

export type AdminLogsPageResult = {
  logs: LogEnrichi[];
  total: number;
};

// Équivalent paginé de listAdminLogs pour /admin/journal : LIMIT/OFFSET
// (via .range) appliqué en base, tri antichronologique conservé — la requête
// ne ramène que la page demandée, pas tout le journal.
export async function listAdminLogsPage(
  page: number,
  pageSize: number,
): Promise<AdminLogsPageResult> {
  const supabase = await createClient();
  const debut = (page - 1) * pageSize;
  const fin = debut + pageSize - 1;

  const { data: logs, error, count } = await supabase
    .from("admin_logs")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(debut, fin);

  if (error) throw new Error(error.message);
  return { logs: await enrichirLogs(logs ?? []), total: count ?? 0 };
}

// Les `limite` actions les plus récentes, pour l'aperçu de la vue
// d'ensemble (évite de charger tout le journal pour n'en afficher que 3).
export async function listAdminLogsRecents(limite: number): Promise<LogEnrichi[]> {
  const supabase = await createClient();

  const { data: logs, error } = await supabase
    .from("admin_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limite);

  if (error) throw new Error(error.message);
  return enrichirLogs(logs ?? []);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Historique des actions de l'équipe sur une boutique (fiche). La RLS de
// admin_logs s'applique : un support ne voit que ses propres lignes.
export async function listAdminLogsBoutique(
  commercantId: string,
  limite: number,
): Promise<LogEnrichi[]> {
  // L'identifiant est inséré dans le filtre .or() : jamais autre chose qu'un uuid.
  if (!UUID.test(commercantId)) return [];
  const supabase = await createClient();

  const { data: logs, error } = await supabase
    .from("admin_logs")
    .select("*")
    .or(`commercant_id.eq.${commercantId},cible_id.eq.${commercantId}`)
    .order("created_at", { ascending: false })
    .limit(limite);

  if (error) throw new Error(error.message);
  return enrichirLogs(logs ?? []);
}

async function enrichirLogs(logs: AdminLog[]): Promise<LogEnrichi[]> {
  if (logs.length === 0) return [];
  const supabase = await createClient();

  const adminIds = [
    ...new Set(logs.map((log) => log.admin_id).filter((id): id is string => Boolean(id))),
  ];
  const commercantIds = [
    ...new Set(logs.map((log) => log.commercant_id).filter((id): id is string => Boolean(id))),
  ];

  const [profiles, commercants] = await Promise.all([
    supabase.from("profiles").select("id, nom").in("id", adminIds),
    // Noms par fonction gardée (boutiques.voir) : la table commercants n'est
    // lisible que par son propriétaire. Sans la permission : pas de nom.
    commercantIds.length > 0
      ? supabase.rpc("admin_noms_boutiques", { p_ids: commercantIds })
      : Promise.resolve({ data: [] as { id: string; nom_commerce: string }[] }),
  ]);

  const nomAdmin = new Map((profiles.data ?? []).map((profile) => [profile.id, profile.nom]));
  const nomCommercant = new Map(
    (commercants.data ?? []).map((commercant) => [commercant.id, commercant.nom_commerce]),
  );

  return logs.map((log) => ({
    ...log,
    adminNom: (log.admin_id ? nomAdmin.get(log.admin_id) : null) || "Admin",
    commercantNom: log.commercant_id ? (nomCommercant.get(log.commercant_id) ?? null) : null,
  }));
}
