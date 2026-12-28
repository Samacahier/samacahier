"use server";

import { createClient } from "@/lib/supabase/server";
import { aPermission } from "@/lib/admin/permissions";
import {
  LONGUEUR_MIN_RECHERCHE,
  MAX_RESULTATS,
  nettoyerRecherche,
  type ResultatRecherche,
} from "@/lib/admin/recherche";

export type ReponseRecherche = { resultats: ResultatRecherche[]; total: number } | { error: string };

// Recherche globale par nom de boutique ou téléphone : mêmes données et même
// garde que la liste « Boutiques » (admin_boutiques, permission boutiques.voir
// revérifiée par la base, comptes de l'équipe exclus, aucun montant).
export async function rechercherBoutiques(valeur: string): Promise<ReponseRecherche> {
  if (!(await aPermission("boutiques.voir"))) return { error: "Accès refusé." };

  const texte = nettoyerRecherche(valeur);
  if (texte.length < LONGUEUR_MIN_RECHERCHE) return { resultats: [], total: 0 };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_boutiques", {
    p_recherche: texte,
    p_statut: "tous",
    p_limite: MAX_RESULTATS,
    p_decalage: 0,
  });
  if (error) return { error: "Recherche impossible pour le moment." };

  const lignes = data ?? [];
  return {
    resultats: lignes.map((ligne) => ({
      id: ligne.id,
      nom: ligne.nom_commerce,
      telephone: ligne.telephone_pro,
      actif: ligne.actif,
    })),
    total: Number(lignes[0]?.nb_total ?? 0),
  };
}
