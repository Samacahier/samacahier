"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { lireTout } from "@/lib/utils/lire-tout";
import type { Database, Stock } from "@/types/database";
import { messageErreur } from "@/lib/utils/erreurs";
import { supprimerPhotoProduit } from "@/lib/utils/photo-produit";
import { historique, type EntreeHistorique, type TypeMouvement } from "@/lib/stocks/etat";
import { lireBoutique } from "@/lib/equipe/boutique";

type StockInsert = Database["public"]["Tables"]["stocks"]["Insert"];

export type StockFormInput = Omit<
  StockInsert,
  "id" | "commercant_id" | "created_at" | "updated_at" | "code_produit"
>;

export async function listStocks(commercantId: string): Promise<Stock[]> {
  const supabase = await createClient();
  // lireTout : au-delà de 1000 lignes, l'API tronquait la liste en silence.
  const { data, error } = await lireTout((d, f) =>
    supabase
      .from("produits_boutique")
      .select("*")
      .eq("commercant_id", commercantId)
      .order("nom_article", { ascending: true })
      .order("id")
      .range(d, f),
  );

  if (error) throw new Error(error.message);
  return data;
}

export async function createStock(input: StockFormInput) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: "Non authentifié." };

  const { error } = await supabase
    .from("stocks")
    .insert({ ...input, commercant_id: (await lireBoutique(supabase, user)).id });

  if (error) return { error: messageErreur(error, "stocks") };

  revalidatePath("/stocks");
  return { error: null };
}

export async function updateStock(id: string, input: Partial<StockFormInput>) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("stocks")
    .update({ ...input, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) return { error: messageErreur(error, "stocks") };

  revalidatePath("/stocks");
  return { error: null };
}

export async function deleteStock(id: string) {
  const supabase = await createClient();
  const { data: produit } = await supabase.from("stocks").select("photo_url").eq("id", id).maybeSingle();
  const { error } = await supabase.from("stocks").delete().eq("id", id);

  if (error) return { error: messageErreur(error, "stocks") };

  // La photo du produit supprimé ne sert plus.
  await supprimerPhotoProduit(supabase, produit?.photo_url);

  revalidatePath("/stocks");
  return { error: null };
}

export type MouvementInput = {
  type: TypeMouvement;
  // Unités reçues ou perdues ; pour un comptage, la quantité en rayon.
  quantite: number;
  prixAchat?: number | null;
  fournisseurId?: string | null;
  observation?: string;
};

export async function mouvementerStock(produitId: string, m: MouvementInput): Promise<{ error: string | null }> {
  if (!Number.isInteger(m.quantite)) return { error: "La quantité doit être un nombre entier." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("mouvementer_stock", {
    p_produit_id: produitId,
    p_type: m.type,
    p_quantite: m.quantite,
    p_prix_achat: m.prixAchat || null,
    p_fournisseur_id: m.fournisseurId || null,
    p_observation: m.observation || null,
  });

  // P0001 : refus écrit pour le commerçant par la base.
  if (error) return { error: error.code === "P0001" ? error.message : messageErreur(error, "stocks") };

  revalidatePath("/stocks");
  revalidatePath("/dashboard");
  return { error: null };
}

const DERNIERS = 100;

export async function getHistoriqueProduit(produitId: string): Promise<{ error: string | null; entrees: EntreeHistorique[] }> {
  const supabase = await createClient();
  const [mouvements, lignes, enPack, anciennes, fournisseurs, produit] = await Promise.all([
    supabase.from("mouvements_boutique").select("*").eq("produit_id", produitId).order("created_at", { ascending: false }).limit(DERNIERS),
    supabase
      .from("vente_lignes")
      .select("id, quantite, created_at, ventes(date_vente, code_vente)")
      .eq("produit_id", produitId)
      .order("created_at", { ascending: false })
      .limit(DERNIERS),
    supabase
      .from("vente_lignes")
      .select("id, quantite, composants, created_at, ventes(date_vente, code_vente)")
      .contains("composants", JSON.stringify([{ produit_id: produitId }]))
      .order("created_at", { ascending: false })
      .limit(DERNIERS),
    // Les ventes de l'ancien formulaire n'ont pas de lignes : leur en-tête en tient lieu.
    supabase
      .from("ventes")
      .select("id, quantite, created_at, date_vente, code_vente, vente_lignes(id)")
      .eq("produit_id", produitId)
      .order("created_at", { ascending: false })
      .limit(DERNIERS),
    supabase.from("fournisseurs").select("id, nom"),
    supabase.from("produits_boutique").select("id, quantite_initiale, created_at").eq("id", produitId).maybeSingle(),
  ]);

  const erreur = mouvements.error ?? lignes.error ?? enPack.error ?? anciennes.error ?? fournisseurs.error ?? produit.error;
  if (erreur) return { error: messageErreur(erreur, "stocks"), entrees: [] };

  const noms = new Map((fournisseurs.data ?? []).map((f) => [f.id, f.nom]));
  const vendusParLigne = (lignes.data ?? []) as unknown as {
    id: string;
    quantite: number;
    created_at: string;
    ventes: { date_vente: string; code_vente: string };
  }[];
  const vendusEnPack = (enPack.data ?? []) as unknown as ((typeof vendusParLigne)[number] & {
    composants: { produit_id: string; quantite: number }[];
  })[];
  const vendusSansLigne = (anciennes.data ?? []) as unknown as {
    id: string;
    quantite: number;
    created_at: string;
    date_vente: string;
    code_vente: string;
    vente_lignes: unknown[];
  }[];

  return {
    error: null,
    entrees: historique(
      (mouvements.data ?? []).map((m) => ({ ...m, fournisseur: m.fournisseur_id ? (noms.get(m.fournisseur_id) ?? null) : null })),
      [
        ...vendusParLigne.map(({ ventes, ...ligne }) => ({ ...ligne, ...ventes })),
        ...vendusEnPack.map(({ ventes, composants, quantite, ...ligne }) => ({
          ...ligne,
          ...ventes,
          quantite: quantite * (composants.find((c) => c.produit_id === produitId)?.quantite ?? 0),
        })),
        ...vendusSansLigne.filter((v) => v.vente_lignes.length === 0),
      ],
      produit.data ?? undefined,
    ),
  };
}
