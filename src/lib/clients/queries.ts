"use server";

import { revalidatePath } from "next/cache";
import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import type { Database, Client } from "@/types/database";
import { messageErreur } from "@/lib/utils/erreurs";
import { lireTout } from "@/lib/utils/lire-tout";
import { creditsDuClient, paiementsDuClient } from "@/lib/clients/suivi";
import { lireBoutique } from "@/lib/equipe/boutique";

type ClientInsert = Database["public"]["Tables"]["clients"]["Insert"];

export type ClientFormInput = Omit<ClientInsert, "id" | "commercant_id" | "created_at">;

export async function listClients(commercantId: string): Promise<Client[]> {
  const supabase = await createSupabaseClient();
  // lireTout : au-delà de 1000 lignes, l'API tronquait la liste en silence.
  const { data, error } = await lireTout((d, f) =>
    supabase
      .from("clients")
      .select("*")
      .eq("commercant_id", commercantId)
      .order("nom", { ascending: true })
      .order("id")
      .range(d, f),
  );

  if (error) throw new Error(error.message);
  return data;
}

export async function createClient(input: ClientFormInput) {
  const supabase = await createSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: "Non authentifié.", client: null };

  const { data: client, error } = await supabase
    .from("clients")
    .insert({ ...input, commercant_id: (await lireBoutique(supabase, user)).id })
    .select()
    .single();

  if (error) return { error: messageErreur(error, "clients"), client: null };

  revalidatePath("/clients");
  revalidatePath("/ventes");
  return { error: null, client };
}

export async function updateClient(id: string, input: Partial<ClientFormInput>) {
  const supabase = await createSupabaseClient();
  const { error } = await supabase.from("clients").update(input).eq("id", id);

  if (error) return { error: messageErreur(error, "clients") };

  revalidatePath("/clients");
  return { error: null };
}

export async function deleteClient(id: string) {
  const supabase = await createSupabaseClient();
  const { error } = await supabase.from("clients").delete().eq("id", id);

  if (error) return { error: messageErreur(error, "clients") };

  revalidatePath("/clients");
  return { error: null };
}

export async function getFicheClient(commercantId: string, clientId: string) {
  const supabase = await createSupabaseClient();

  const [clients, ventes, creances, caisse, commercant] = await Promise.all([
    listClients(commercantId),
    lireTout((d, f) =>
      supabase
        .from("ventes")
        .select("id, date_vente, description, quantite, montant_total, montant_encaisse, statut, vente_lignes(description, quantite), creances(montant, montant_rembourse, statut)")
        .eq("commercant_id", commercantId)
        .eq("client_id", clientId)
        .order("date_vente", { ascending: false })
        .order("id")
        .range(d, f),
    ),
    lireTout((d, f) =>
      supabase.from("creances").select("*").eq("commercant_id", commercantId).order("created_at").order("id").range(d, f),
    ),
    lireTout((d, f) =>
      supabase
        .from("caisse")
        .select("creance_id, montant, motif, mode_paiement, date_mouvement")
        .eq("commercant_id", commercantId)
        .eq("type_mouvement", "entree")
        .or("creance_id.not.is.null,motif.like.Remboursement *")
        .order("id")
        .range(d, f),
    ),
    supabase.from("commercants").select("nom_commerce, delai_alerte_jours").eq("id", commercantId).single(),
  ]);

  const erreur = ventes.error ?? creances.error ?? caisse.error ?? commercant.error;
  if (erreur) throw new Error(erreur.message);

  const client = clients.find((c) => c.id === clientId);
  if (!client) return null;

  const credits = creditsDuClient(client, creances.data);

  return {
    client,
    ventes: ventes.data,
    credits,
    paiements: paiementsDuClient(
      client,
      new Set(credits.map((c) => c.id)),
      caisse.data,
      clients.map((c) => c.nom),
    ),
    nomCommerce: commercant.data?.nom_commerce ?? "votre boutique",
    delaiAlerte: commercant.data?.delai_alerte_jours,
  };
}
