"use server";

import { createClient } from "@/lib/supabase/server";
import { lireTout } from "@/lib/utils/lire-tout";
import { calculerMarge, type Marge } from "@/lib/rapports/marge";
import {
  chargesExploitation,
  depensesParCategorie,
  encaisse,
  mouvementsPersonnels,
  parStatut,
  soldeCaisse,
  ventesDansLeTemps,
  type Barre,
} from "@/lib/rapports/indicateurs";

export type Rapport = {
  chiffreAffaires: number;
  encaisse: number;
  onMeDoit: number;
  depenses: number;
  caisse: number;
  marge: Marge;
  resultat: number;
  personnel: ReturnType<typeof mouvementsPersonnels>;
  ventesParStatut: ReturnType<typeof parStatut>;
  ventesDansLeTemps: Barre[];
  depensesParCategorie: Barre[];
};

// `debut`/`fin` : dates (AAAA-MM-JJ) incluses.
export async function getRapport(commercantId: string, debut: string, fin: string): Promise<Rapport> {
  const supabase = await createClient();
  const lendemain = new Date(`${fin}T00:00:00Z`);
  lendemain.setUTCDate(lendemain.getUTCDate() + 1);

  const [ventes, depenses, caisse, creances, produits, commercant] = await Promise.all([
    lireTout((d, f) =>
      supabase
        .from("ventes")
        .select(
          "date_vente, montant_total, statut, remise, produit_id, quantite, prix_unitaire, couts_ventes(cout_unitaire), vente_lignes(produit_id, quantite, prix_unitaire, composants, couts_ventes(cout_unitaire))",
        )
        .eq("commercant_id", commercantId)
        .gte("date_vente", debut)
        .lte("date_vente", fin)
        .order("id")
        .range(d, f),
    ),
    lireTout((d, f) =>
      supabase
        .from("depenses")
        .select("montant, categorie")
        .eq("commercant_id", commercantId)
        .gte("date_depense", debut)
        .lte("date_depense", fin)
        .order("id")
        .range(d, f),
    ),
    // Depuis le début : le solde de caisse en a besoin.
    lireTout((d, f) =>
      supabase
        .from("caisse")
        .select("type_mouvement, type_poche, montant, motif, vente_id, date_mouvement")
        .eq("commercant_id", commercantId)
        .lt("date_mouvement", lendemain.toISOString().slice(0, 10))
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
    // Tout le catalogue plutôt qu'un filtre .in("id", [...]) : la liste
    // d'identifiants dépassait la longueur maximale d'URL de l'API.
    lireTout((d, f) =>
      supabase.from("stocks").select("id, prix_achat").eq("commercant_id", commercantId).order("id").range(d, f),
    ),
    supabase.from("commercants").select("solde_initial_caisse").eq("id", commercantId).single(),
  ]);

  const erreur = ventes.error ?? depenses.error ?? caisse.error ?? creances.error ?? produits.error ?? commercant.error;
  if (erreur) throw new Error(erreur.message);

  const marge = calculerMarge(ventes.data, new Map(produits.data.map((p) => [p.id, p.prix_achat])));

  return {
    chiffreAffaires: ventes.data.reduce((s, v) => s + v.montant_total, 0),
    encaisse: encaisse(caisse.data, debut, fin),
    onMeDoit: creances.data.reduce((s, c) => s + (c.montant - c.montant_rembourse), 0),
    depenses: depenses.data.reduce((s, d) => s + d.montant, 0),
    caisse: soldeCaisse(caisse.data, commercant.data?.solde_initial_caisse ?? 0, fin),
    marge,
    resultat: marge.marge - chargesExploitation(depenses.data),
    personnel: mouvementsPersonnels(caisse.data, debut, fin),
    ventesParStatut: parStatut(ventes.data),
    ventesDansLeTemps: ventesDansLeTemps(ventes.data),
    depensesParCategorie: depensesParCategorie(depenses.data),
  };
}
