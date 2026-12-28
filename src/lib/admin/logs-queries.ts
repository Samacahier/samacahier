"use server";

import { createClient } from "@/lib/supabase/server";
import type { AdminLog } from "@/types/database";
import { bornesPeriode, type FiltresJournal } from "@/lib/admin/journal";

export type LogEnrichi = AdminLog & {
  adminNom: string;
  commercantNom: string | null;
  // Nom de la cible : boutique (boutiques.voir) ou membre de l'équipe.
  cibleNom: string | null;
};

export type AdminLogsPageResult = {
  logs: LogEnrichi[];
  total: number;
};

// Page du journal pour /admin/journal : filtres, LIMIT/OFFSET (via .range)
// et tri antichronologique appliqués en base ; la RLS limite les lignes
// (support : les siennes). Les filtres arrivent déjà validés
// (lireFiltresJournal) : uuid, action et cible connues, dates réelles.
export async function listAdminLogsPage(
  page: number,
  pageSize: number,
  filtres?: Omit<FiltresJournal, "page">,
): Promise<AdminLogsPageResult> {
  const supabase = await createClient();
  const debut = (page - 1) * pageSize;
  const fin = debut + pageSize - 1;

  let requete = supabase.from("admin_logs").select("*", { count: "exact" });
  if (filtres) {
    const { depuis, avant } = bornesPeriode({ ...filtres, page });
    if (filtres.admin) requete = requete.eq("admin_id", filtres.admin);
    if (filtres.action) requete = requete.eq("action", filtres.action);
    if (filtres.cible) requete = requete.eq("cible_type", filtres.cible);
    if (depuis) requete = requete.gte("created_at", depuis);
    if (avant) requete = requete.lt("created_at", avant);
  }

  const { data: logs, error, count } = await requete
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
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

  const ciblesEquipe = logs
    .filter((log) => log.cible_type === "equipe")
    .map((log) => log.cible_id);
  const ciblesBoutique = logs
    .filter((log) => log.cible_type === "boutique" || log.cible_type === "compte")
    .map((log) => log.cible_id);
  const adminIds = [
    ...new Set([...logs.map((log) => log.admin_id), ...ciblesEquipe].filter((id): id is string => Boolean(id))),
  ];
  const commercantIds = [
    ...new Set(
      [...logs.map((log) => log.commercant_id), ...ciblesBoutique].filter((id): id is string => Boolean(id)),
    ),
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
    cibleNom: !log.cible_id
      ? null
      : log.cible_type === "equipe"
        ? (nomAdmin.get(log.cible_id) ?? null)
        : (nomCommercant.get(log.cible_id) ?? null),
  }));
}
