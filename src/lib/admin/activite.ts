import { createClient } from "@/lib/supabase/server";
import type { ActiviteCommercantSql } from "@/types/database";

// Suivi d'activité des commerçants (évolution n°4). Les calculs (dernière
// vente, dernière connexion, statut, filtres, pagination) sont faits en SQL
// par admin_activite_commercants : voir la migration 20261203173636.

export type ActiviteFiltre = "tous" | "actifs" | "inactifs" | "jamais_vendu";

export const FILTRES_ACTIVITE: { valeur: ActiviteFiltre; label: string }[] = [
  { valeur: "inactifs", label: "Inactifs" },
  { valeur: "jamais_vendu", label: "Jamais de vente" },
  { valeur: "actifs", label: "Actifs" },
  { valeur: "tous", label: "Tous" },
];

export function lireFiltre(valeur: string | undefined): ActiviteFiltre {
  return FILTRES_ACTIVITE.some((f) => f.valeur === valeur) ? (valeur as ActiviteFiltre) : "inactifs";
}

export type ActiviteCompteurs = { total: number; actifs: number; inactifs: number; jamais_vendu: number };

export async function getCompteursActivite(): Promise<ActiviteCompteurs> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_activite_compteurs");
  if (error) throw new Error(error.message);
  return {
    total: Number(data.total),
    actifs: Number(data.actifs),
    inactifs: Number(data.inactifs),
    jamais_vendu: Number(data.jamais_vendu),
  };
}

export async function listActivite(params: {
  filtre: ActiviteFiltre;
  recherche?: string;
  limite: number;
  decalage: number;
}): Promise<{ lignes: ActiviteCommercantSql[]; total: number; autorise: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_activite_commercants", {
    p_filtre: params.filtre,
    p_recherche: params.recherche?.trim() || null,
    p_limite: params.limite,
    p_decalage: params.decalage,
  });
  // Sans boutiques.voir (Analyste) : compteurs seulement, pas de liste.
  if (error?.code === "42501") return { lignes: [], total: 0, autorise: false };
  if (error) throw new Error(error.message);
  const lignes = data ?? [];
  return { lignes, total: lignes.length ? Number(lignes[0].total) : 0, autorise: true };
}

// Nombre de jours écoulés depuis une date (null si jamais).
export function joursDepuis(date: string | null, maintenant = Date.now()): number | null {
  if (!date) return null;
  return Math.max(0, Math.floor((maintenant - new Date(date).getTime()) / 86_400_000));
}

export function dateCourte(date: string | null): string {
  if (!date) return "—";
  return new Date(date).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Dakar",
  });
}

// CSV pour Excel (version française) : séparateur « ; », BOM UTF-8 pour les
// accents, guillemets doublés. Une cellule qui commence par = + - @ est
// préfixée d'une apostrophe pour qu'Excel ne l'exécute pas comme formule.
export function versCsv(lignes: ActiviteCommercantSql[]): string {
  const cellule = (v: string | number | null) => {
    let texte = v === null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(texte)) texte = `'${texte}`;
    return `"${texte.replace(/"/g, '""')}"`;
  };
  const date = (d: string | null) => (d ? new Date(d).toISOString().slice(0, 10) : "");
  const entete = [
    "Établissement",
    "E-mail",
    "Téléphone",
    "Inscription",
    "Dernière connexion",
    "Dernière vente",
    "Jours sans activité",
    "Nombre de ventes",
    "Statut",
    "Compte",
  ];
  const corps = lignes.map((l) =>
    [
      l.nom_commerce,
      l.email,
      l.telephone,
      date(l.inscrit_le),
      date(l.derniere_connexion),
      date(l.derniere_vente),
      joursDepuis(l.derniere_activite ?? l.inscrit_le),
      Number(l.nombre_ventes),
      l.statut === "actif" ? "Actif" : "Inactif",
      l.compte_actif ? "Ouvert" : "Désactivé",
    ]
      .map(cellule)
      .join(";"),
  );
  return "﻿" + [entete.map(cellule).join(";"), ...corps].join("\r\n") + "\r\n";
}
