"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { lireTout } from "@/lib/utils/lire-tout";
import type { Database, Caisse } from "@/types/database";
import { messageErreur } from "@/lib/utils/erreurs";
import { lignesDeTransfert } from "@/lib/caisse/flux";
import type { ModeSaisi } from "@/lib/caisse/flux";
import { lireBoutique } from "@/lib/equipe/boutique";

type CaisseInsert = Database["public"]["Tables"]["caisse"]["Insert"];

export type CaisseFormInput = Omit<
  CaisseInsert,
  "id" | "commercant_id" | "created_at"
>;

export type MouvementCaisseDetail = Caisse & {
  ventes: { mode_paiement: string | null } | null;
  depenses: { mode_paiement: string | null; categorie: string | null } | null;
};

export async function listCaisse(commercantId: string): Promise<MouvementCaisseDetail[]> {
  const supabase = await createClient();
  // lireTout : au-delà de 1000 lignes, l'API tronquait la liste en silence.
  const { data, error } = await lireTout((d, f) =>
    supabase
      .from("caisse")
      // La vente et la dépense portent le moyen de paiement et la catégorie.
      .select("*, ventes(mode_paiement), depenses(mode_paiement, categorie)")
      .eq("commercant_id", commercantId)
      .order("date_mouvement", { ascending: false })
      .order("id")
      .range(d, f),
  );

  if (error) throw new Error(error.message);
  return data;
}

export async function createMouvement(input: CaisseFormInput) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: "Non authentifié." };

  const { error } = await supabase
    .from("caisse")
    .insert({ ...input, commercant_id: (await lireBoutique(supabase, user)).id });

  if (error) return { error: messageErreur(error, "caisse") };

  revalidatePath("/caisse");
  return { error: null };
}

// Une seule requête : les deux lignes sont enregistrées ensemble ou pas du tout.
export async function transferer(input: {
  type_poche: Caisse["type_poche"];
  montant: number;
  de: ModeSaisi;
  vers: ModeSaisi;
  date_mouvement: string;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: "Non authentifié." };
  if (input.de === input.vers) return { error: "Choisissez deux moyens différents." };
  if (!(input.montant > 0)) return { error: "Le montant doit être supérieur à 0." };

  const boutique = await lireBoutique(supabase, user);
  const { error } = await supabase.from("caisse").insert(
    lignesDeTransfert(input.montant, input.de, input.vers).map((ligne) => ({
      ...ligne,
      commercant_id: boutique.id,
      type_poche: input.type_poche,
      date_mouvement: input.date_mouvement,
    })),
  );

  if (error) return { error: messageErreur(error, "caisse") };

  revalidatePath("/caisse");
  return { error: null };
}

export async function updateMouvement(id: string, input: Partial<CaisseFormInput>) {
  const supabase = await createClient();
  const { error } = await supabase.from("caisse").update(input).eq("id", id);

  if (error) return { error: messageErreur(error, "caisse") };

  revalidatePath("/caisse");
  return { error: null };
}

export async function deleteMouvement(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("caisse").delete().eq("id", id);

  if (error) return { error: messageErreur(error, "caisse") };

  revalidatePath("/caisse");
  return { error: null };
}
