"use server";

import { createClient } from "@/lib/supabase/server";
import type { BoutiqueListeSql } from "@/types/database";
import { lireStatut, type StatutBoutique } from "@/lib/admin/boutiques";

// Compteurs seulement (ventes, produits), aucun montant : le CA ou le solde
// d'une boutique ne se lit qu'avec une autorisation motivée.
export type BoutiqueListe = BoutiqueListeSql;

export type BoutiquesPageParams = {
  page: number;
  pageSize: number;
  recherche?: string;
  statut?: StatutBoutique;
};

export type BoutiquesPageResult = {
  boutiques: BoutiqueListe[];
  total: number;
};

// Liste « Boutiques » : recherche (nom ou téléphone), filtre de statut, tri
// par dernière activité et pagination faits en base par admin_boutiques
// (permission boutiques.voir, migration 20261226140000), qui ne renvoie que
// la page demandée (au plus 100 lignes) et le total du filtre.
export async function listBoutiquesPage(params: BoutiquesPageParams): Promise<BoutiquesPageResult> {
  const supabase = await createClient();
  const { page, pageSize, recherche, statut = "tous" } = params;

  const { data, error } = await supabase.rpc("admin_boutiques", {
    p_recherche: recherche?.trim() || null,
    p_statut: lireStatut(statut),
    p_limite: pageSize,
    p_decalage: (Math.max(1, page) - 1) * pageSize,
  });

  if (error) throw new Error(error.message);

  const lignes = data ?? [];
  return { boutiques: lignes, total: Number(lignes[0]?.nb_total ?? 0) };
}

export type AdminKpis = {
  totalCommercants: number;
  commercantsActifs: number;
  caCumuleMois: number;
  nouveauxInscrits7j: number;
  inactifs14j: number;
  inscriptionsParJour: { date: string; count: number }[];
  actives14j: number;
  jamaisVendu: number;
  suspendus: number;
  nouveaux30j: number;
  // Entre 0 et 1 ; null si aucune boutique n'était active le mois précédent.
  retention: number | null;
};

// KPIs de la Vue d'ensemble, agrégés par Postgres (fonction SQL admin_kpis,
// migration 20261108120000). Remplace l'ancien calcul en mémoire à partir de
// listes complètes, tronquées à 1000 lignes par l'API Supabase : c'est ce
// qui bloquait "Commerçants actifs" à 1000 et faussait le CA du mois et le
// nombre d'inactifs. Un commerçant est inactif s'il n'a ni vente, ni dépense,
// ni mouvement de caisse depuis la durée réglée (14 jours par défaut) (date d'inscription à défaut).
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
    actives14j: Number(data.actives_14j),
    jamaisVendu: Number(data.jamais_vendu),
    suspendus: Number(data.suspendus),
    nouveaux30j: Number(data.nouveaux_30j),
    retention: data.retention === null || data.retention === undefined ? null : Number(data.retention),
  };
}

export type DerniereInscription = { id: string; nomCommerce: string; creeLe: string };

// Dernières boutiques inscrites (Vue d'ensemble) : des noms, donc
// boutiques.voir ; la page ne l'appelle pas pour l'Analyste.
export async function listDernieresInscriptions(nombre: number): Promise<DerniereInscription[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_dernieres_inscriptions", { p_limite: nombre });
  if (error) throw new Error(error.message);
  return (data ?? []).map((ligne) => ({
    id: ligne.id,
    nomCommerce: ligne.nom_commerce,
    creeLe: ligne.cree_le,
  }));
}
