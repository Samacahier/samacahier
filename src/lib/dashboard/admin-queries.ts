"use server";

import { createClient } from "@/lib/supabase/server";
import type { CommercantListeSql } from "@/types/database";

// Aucun montant par boutique ici (ni CA ni solde) : ce sont des données
// commerciales, lisibles seulement avec une autorisation motivée.
export type CommercantOverview = {
  commercant: Omit<CommercantListeSql, "derniere_activite" | "total">;
  derniereActivite: string | null;
};

export type CommercantsFiltre = "tous" | "actifs" | "desactives";
export type CommercantsTri = "recent" | "activite";

export type CommercantsPageParams = {
  page: number;
  pageSize: number;
  recherche?: string;
  filtre?: CommercantsFiltre;
  tri?: CommercantsTri;
};

export type CommercantsPageResult = {
  overviews: CommercantOverview[];
  total: number;
};

// Liste /admin/dashboard ("Commerçants") : filtre, tri et pagination faits
// en base par la fonction admin_commercants_liste (permission boutiques.voir,
// migration 20261226130000), qui ne renvoie que la page demandée.
export async function listCommercantsOverviewPage(
  params: CommercantsPageParams,
): Promise<CommercantsPageResult> {
  const supabase = await createClient();
  const { page, pageSize, recherche, filtre = "tous", tri = "recent" } = params;

  const { data, error } = await supabase.rpc("admin_commercants_liste", {
    p_recherche: recherche?.trim() || null,
    p_filtre: filtre,
    p_tri: tri,
    p_limite: pageSize,
    p_decalage: (page - 1) * pageSize,
  });

  if (error) throw new Error(error.message);

  const lignes = data ?? [];
  const overviews: CommercantOverview[] = lignes.map(({ derniere_activite, ...commercant }) => ({
    commercant,
    derniereActivite: derniere_activite,
  }));

  return { overviews, total: Number(lignes[0]?.total ?? 0) };
}

export type AdminKpis = {
  totalCommercants: number;
  commercantsActifs: number;
  caCumuleMois: number;
  nouveauxInscrits7j: number;
  inactifs14j: number;
  inscriptionsParJour: { date: string; count: number }[];
};

// KPIs de la Vue d'ensemble, agrégés par Postgres (fonction SQL admin_kpis,
// migration 20261108120000). Remplace l'ancien calcul en mémoire à partir de
// listes complètes, tronquées à 1000 lignes par l'API Supabase : c'est ce
// qui bloquait "Commerçants actifs" à 1000 et faussait le CA du mois et le
// nombre d'inactifs. Un commerçant est inactif s'il n'a ni vente, ni dépense,
// ni mouvement de caisse depuis 14 jours (date d'inscription à défaut).
export async function getAdminKpis(): Promise<AdminKpis> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_kpis");

  if (error) throw new Error(error.message);

  return {
    totalCommercants: Number(data.total_commercants),
    commercantsActifs: Number(data.commercants_actifs),
    caCumuleMois: Number(data.ca_cumule_mois),
    nouveauxInscrits7j: Number(data.nouveaux_inscrits_7j),
    inactifs14j: Number(data.inactifs_14j),
    inscriptionsParJour: (data.inscriptions_par_jour ?? []).map((jour) => ({
      date: jour.date,
      count: Number(jour.count),
    })),
  };
}

// Boutiques les plus récemment actives. Plus de classement par CA : le
// montant par boutique n'est plus exposé sans autorisation motivée.
export async function listTopCommercants(nombre: number): Promise<CommercantOverview[]> {
  const { overviews } = await listCommercantsOverviewPage({
    page: 1,
    pageSize: nombre,
    tri: "activite",
  });
  return overviews;
}
