"use server";

import { enAlerte } from "@/lib/stocks/etat";
import { encaisse } from "@/lib/rapports/indicateurs";
import { createClient } from "@/lib/supabase/server";
import { lireTout } from "@/lib/utils/lire-tout";

export type DashboardStats = {
  chiffreAffaires: number;
  totalVentesNombre: number;
  encaissements: number;
  totalDepenses: number;
  totalCreancesEnCours: number;
  soldeCaisse: number;
  soldePoche: number;
  produitsEnAlerte: { id: string; nomArticle: string }[];
};

export type OperationRecente = {
  id: string;
  type: "vente" | "depense";
  description: string;
  montant: number;
  date: string;
};

// Bornes [début, fin) du mois en cours, au format date ISO (YYYY-MM-DD).
function bornesMoisEnCours() {
  const maintenant = new Date();
  const debut = new Date(
    Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), 1),
  );
  const fin = new Date(
    Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth() + 1, 1),
  );
  return { debut: debut.toISOString().slice(0, 10), fin: fin.toISOString().slice(0, 10) };
}

// CA, encaissements et dépenses sont bornés au mois en cours. Le solde des
// poches, les créances en cours et les alertes de stock sont des états
// courants, non bornés dans le temps.
// `soldesInitiaux` : fournis par l'admin (admin_soldes_initiaux, autorisation
// motivée requise), qui ne lit plus la table commercants d'une autre boutique.
export async function getDashboardStats(
  commercantId: string,
  soldesInitiaux?: { caisse: number; poche: number },
): Promise<DashboardStats> {
  const supabase = await createClient();
  const { debut, fin } = bornesMoisEnCours();

  const [ventes, depenses, caisse, creances, stocks, commercant] = await Promise.all([
    lireTout((d, f) =>
      supabase
        .from("ventes")
        .select("montant_total")
        .eq("commercant_id", commercantId)
        .gte("date_vente", debut)
        .lt("date_vente", fin)
        .order("id")
        .range(d, f),
    ),
    lireTout((d, f) =>
      supabase
        .from("depenses")
        .select("montant")
        .eq("commercant_id", commercantId)
        .gte("date_depense", debut)
        .lt("date_depense", fin)
        .order("id")
        .range(d, f),
    ),
    lireTout((d, f) =>
      supabase
        .from("caisse")
        .select("type_mouvement, montant, type_poche, motif, vente_id, date_mouvement")
        .eq("commercant_id", commercantId)
        .order("id")
        .range(d, f),
    ),
    lireTout((d, f) =>
      supabase
        .from("creances")
        .select("montant, montant_rembourse")
        .eq("commercant_id", commercantId)
        .neq("statut", "soldee")
        .order("id")
        .range(d, f),
    ),
    lireTout((d, f) =>
      supabase
        .from("produits_boutique")
        .select("id, nom_article, quantite, seuil_alerte")
        .eq("commercant_id", commercantId)
        .order("id")
        .range(d, f),
    ),
    soldesInitiaux
      ? Promise.resolve({
          data: {
            solde_initial_caisse: soldesInitiaux.caisse,
            solde_initial_poche: soldesInitiaux.poche,
          },
        })
      : supabase
          .from("commercants")
          .select("solde_initial_caisse, solde_initial_poche")
          .eq("id", commercantId)
          .single(),
  ]);

  const chiffreAffaires = (ventes.data ?? []).reduce(
    (somme, vente) => somme + vente.montant_total,
    0,
  );
  const totalVentesNombre = ventes.data?.length ?? 0;
  // Même règle que les rapports : les remboursements de crédits comptent aussi.
  const dernierJour = new Date(Date.parse(fin) - 86_400_000).toISOString().slice(0, 10);
  const encaissements = encaisse(caisse.data ?? [], debut, dernierJour);

  const totalDepenses = (depenses.data ?? []).reduce(
    (somme, depense) => somme + depense.montant,
    0,
  );

  const totalCreancesEnCours = (creances.data ?? []).reduce(
    (somme, creance) => somme + (creance.montant - creance.montant_rembourse),
    0,
  );

  const produitsEnAlerte = (stocks.data ?? [])
    .filter(enAlerte)
    .map((stock) => ({ id: stock.id, nomArticle: stock.nom_article }));

  const mouvementsPoche = (poche: "caisse" | "poche") =>
    (caisse.data ?? []).filter((mouvement) => mouvement.type_poche === poche);

  const soldeDune = (poche: "caisse" | "poche", initial: number) =>
    initial +
    mouvementsPoche(poche).reduce(
      (solde, m) => solde + (m.type_mouvement === "entree" ? m.montant : -m.montant),
      0,
    );

  const soldeCaisse = soldeDune("caisse", commercant.data?.solde_initial_caisse ?? 0);
  const soldePoche = soldeDune("poche", commercant.data?.solde_initial_poche ?? 0);

  return {
    chiffreAffaires,
    totalVentesNombre,
    encaissements,
    totalDepenses,
    totalCreancesEnCours,
    soldeCaisse,
    soldePoche,
    produitsEnAlerte,
  };
}

// Dernier flux d'opérations (ventes + dépenses confondues), pour la section
// "Dernières opérations" de l'accueil.
export async function getDernieresOperations(
  commercantId: string,
  limite: number,
): Promise<OperationRecente[]> {
  const supabase = await createClient();

  const [ventes, depenses] = await Promise.all([
    supabase
      .from("ventes")
      .select("id, description, montant_total, date_vente")
      .eq("commercant_id", commercantId)
      .order("date_vente", { ascending: false })
      .limit(limite),
    supabase
      .from("depenses")
      .select("id, libelle, montant, date_depense")
      .eq("commercant_id", commercantId)
      .order("date_depense", { ascending: false })
      .limit(limite),
  ]);

  const operations: OperationRecente[] = [
    ...(ventes.data ?? []).map((vente) => ({
      id: vente.id,
      type: "vente" as const,
      description: vente.description,
      montant: vente.montant_total,
      date: vente.date_vente,
    })),
    ...(depenses.data ?? []).map((depense) => ({
      id: depense.id,
      type: "depense" as const,
      description: depense.libelle,
      montant: depense.montant,
      date: depense.date_depense,
    })),
  ];

  return operations
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limite);
}
