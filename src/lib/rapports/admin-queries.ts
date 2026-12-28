"use server";

import { createClient } from "@/lib/supabase/server";
import { lireTout } from "@/lib/utils/lire-tout";

const NOMBRE_MOIS_EVOLUTION = 6;

export type CaMensuel = { mois: string; ca: number };

// CA cumulé de la plateforme (tous commerçants confondus), mois par mois,
// sur les NOMBRE_MOIS_EVOLUTION derniers mois (mois en cours inclus).
export async function getEvolutionCaPlateforme(): Promise<CaMensuel[]> {
  const supabase = await createClient();

  // Agrégé en SQL (migration 20261108140000) : l'ancien calcul additionnait
  // dans Next.js des ventes tronquées à 1000 lignes par l'API.
  const { data, error } = await supabase.rpc("admin_ca_par_mois", {
    p_nombre_mois: NOMBRE_MOIS_EVOLUTION,
  });
  if (error) throw new Error(error.message);

  return (data ?? []).map((ligne) => ({ mois: ligne.mois, ca: Number(ligne.ca) }));
}

// ca : null quand le montant est masqué (pas d'autorisation motivée en cours
// sur la boutique) ; à afficher « — », jamais 0.
export type ComparatifCommercant = {
  commercantId: string;
  nomCommerce: string;
  ca: number | null;
  nombreVentes: number;
};

export type ComparatifCommercantsPageResult = {
  lignes: ComparatifCommercant[];
  total: number;
};

// Équivalent paginé de getComparatifCommercants : la page de commerçants est
// choisie en base (LIMIT/OFFSET, ordre alphabétique), puis les ventes du
// mois ne sont chargées que pour CES commerçants (.in), pas pour toute la
// plateforme.
export async function getComparatifCommercantsPage(
  page: number,
  pageSize: number,
): Promise<ComparatifCommercantsPageResult> {
  const supabase = await createClient();
  const maintenant = new Date();
  const debut = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), 1))
    .toISOString()
    .slice(0, 10);
  const fin = new Date(
    Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth() + 1, 1),
  )
    .toISOString()
    .slice(0, 10);

  const debutPage = (page - 1) * pageSize;
  const finPage = debutPage + pageSize - 1;

  // Noms par fonction gardée (boutiques.voir) : la table commercants n'est
  // lisible que par son propriétaire.
  const {
    data: commercants,
    error,
    count,
  } = await supabase
    .rpc("admin_noms_boutiques", { p_ids: null }, { count: "exact" })
    .order("nom_commerce", { ascending: true })
    .order("id", { ascending: true })
    .range(debutPage, finPage);

  // Sans boutiques.voir (Analyste) : pas de comparatif par boutique.
  if (error?.code === "42501") return { lignes: [], total: 0 };
  if (error) throw new Error(error.message);
  if (!commercants || commercants.length === 0) return { lignes: [], total: count ?? 0 };

  const idsPage = commercants.map((commercant) => commercant.id);
  const parCommercant = await caParCommercant(debut, fin, idsPage);

  const lignes = commercants.map((commercant) => ({
    commercantId: commercant.id,
    nomCommerce: commercant.nom_commerce,
    ...chiffresDuMois(parCommercant, commercant.id),
  }));

  return { lignes, total: count ?? 0 };
}

// CA et nombre de ventes du mois en cours, un commerçant par ligne, pour
// TOUTE la plateforme. Le tableau affiché à l'écran utilise désormais
// getComparatifCommercantsPage (paginée) ; cette version complète ne sert
// plus qu'à l'export CSV, déclenché à la demande depuis ComparatifTable.
export async function getComparatifCommercants(): Promise<ComparatifCommercant[]> {
  const supabase = await createClient();
  const maintenant = new Date();
  const debut = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), 1))
    .toISOString()
    .slice(0, 10);
  const fin = new Date(
    Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth() + 1, 1),
  )
    .toISOString()
    .slice(0, 10);

  const [commercants, parCommercant] = await Promise.all([
    lireTout((d, f) =>
      supabase.rpc("admin_noms_boutiques", { p_ids: null }).order("id").range(d, f),
    ),
    caParCommercant(debut, fin, null),
  ]);

  return (commercants.data ?? []).map((commercant) => ({
    commercantId: commercant.id,
    nomCommerce: commercant.nom_commerce,
    ...chiffresDuMois(parCommercant, commercant.id),
  }));
}

// Aucune ligne SQL (aucune vente ce mois) : montant non communiqué (null,
// affiché « — ») plutôt que 0, pour qu'un montant ne s'affiche jamais sans
// autorisation motivée.
function chiffresDuMois(
  parCommercant: Map<string, { ca: number | null; nombreVentes: number }>,
  commercantId: string,
): { ca: number | null; nombreVentes: number } {
  return parCommercant.get(commercantId) ?? { ca: null, nombreVentes: 0 };
}

// CA + nombre de ventes par commerçant, agrégés en SQL (fonction
// admin_ca_par_commercant) au lieu d'additionner des ventes tronquées à
// 1000 lignes par l'API.
async function caParCommercant(
  debut: string,
  fin: string,
  commercantIds: string[] | null,
): Promise<Map<string, { ca: number | null; nombreVentes: number }>> {
  const supabase = await createClient();
  const { data, error } = await lireTout((d, f) =>
    supabase
      .rpc("admin_ca_par_commercant", {
        p_debut: debut,
        p_fin: fin,
        ...(commercantIds ? { p_commercant_ids: commercantIds } : {}),
      })
      .order("commercant_id")
      .range(d, f),
  );
  if (error) throw new Error(error.message);

  return new Map(
    data.map((ligne) => [
      ligne.commercant_id,
      {
        ca: ligne.ca === null ? null : Number(ligne.ca),
        nombreVentes: Number(ligne.nombre_ventes),
      },
    ]),
  );
}
