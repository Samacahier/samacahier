"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { lireTout } from "@/lib/utils/lire-tout";
import { messageErreur } from "@/lib/utils/erreurs";
import { bilanDuJour, especesAttendues } from "@/lib/cloture/bilan";
import { lireBoutique } from "@/lib/equipe/boutique";

export async function getJournee(commercantId: string, jour: string) {
  const supabase = await createClient();
  const lendemain = new Date(Date.parse(jour) + 86_400_000).toISOString().slice(0, 10);

  const [ventes, depenses, credits, caisse, cloture, precedente, commercant] = await Promise.all([
    lireTout((d, f) =>
      supabase
        .from("ventes")
        .select("montant_total, montant_encaisse, statut")
        .eq("commercant_id", commercantId)
        .eq("date_vente", jour)
        .order("id")
        .range(d, f),
    ),
    lireTout((d, f) =>
      supabase.from("depenses").select("montant").eq("commercant_id", commercantId).eq("date_depense", jour).order("id").range(d, f),
    ),
    lireTout((d, f) =>
      supabase
        .from("creances")
        .select("montant")
        .eq("commercant_id", commercantId)
        .gte("created_at", jour)
        .lt("created_at", lendemain)
        .order("id")
        .range(d, f),
    ),
    lireTout((d, f) =>
      supabase
        .from("caisse")
        .select("*, ventes(mode_paiement), depenses(mode_paiement, categorie)")
        .eq("commercant_id", commercantId)
        .lt("date_mouvement", lendemain)
        .order("id")
        .range(d, f),
    ),
    supabase.from("clotures").select("compte, attendu").eq("commercant_id", commercantId).eq("jour", jour).maybeSingle(),
    supabase
      .from("clotures")
      .select("jour, compte")
      .eq("commercant_id", commercantId)
      .lt("jour", jour)
      .order("jour", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from("commercants").select("solde_initial_caisse").eq("id", commercantId).single(),
  ]);

  const erreur =
    ventes.error ?? depenses.error ?? credits.error ?? caisse.error ?? cloture.error ?? precedente.error ?? commercant.error;
  if (erreur) throw new Error(erreur.message);

  const initial = commercant.data?.solde_initial_caisse ?? 0;

  return {
    bilan: bilanDuJour(jour, ventes.data, depenses.data, credits.data, caisse.data, initial),
    especes: especesAttendues(jour, caisse.data, initial, precedente.data),
    cloture: cloture.data,
  };
}

export async function enregistrerComptage(jour: string, compte: number): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: "Non authentifié." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(jour) || jour > new Date().toISOString().slice(0, 10)) return { error: "Jour invalide." };
  if (!Number.isFinite(compte) || compte < 0) return { error: "Montant compté invalide." };

  // L'attendu est recalculé ici : il ne vient pas du navigateur.
  const { especes } = await getJournee((await lireBoutique(supabase, user)).id, jour);
  const { error } = await supabase
    .from("clotures")
    .upsert(
      { commercant_id: (await lireBoutique(supabase, user)).id, jour, compte, attendu: especes.attendu, updated_at: new Date().toISOString() },
      { onConflict: "commercant_id,jour" },
    );

  if (error) return { error: messageErreur(error, "clotures") };

  revalidatePath("/rapports/jour");
  return { error: null };
}
