"use server";

import { createClient } from "@/lib/supabase/server";
import type { Commercant } from "@/types/database";

export async function getCommercant(id: string): Promise<Commercant | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("commercants")
    .select("*")
    .eq("id", id)
    .single();

  if (error) return null;
  return data;
}

const CHAMPS_MODIFIABLES = [
  "nom_commerce",
  "activite",
  "logo_url",
  "ninea",
  "rccm",
  "telephone_pro",
  "email_pro",
  "adresse",
  "ville_region",
  "devise",
  "solde_initial_caisse",
  "solde_initial_poche",
  "vente_hors_stock",
  "delai_alerte_jours",
  "moyens_paiement",
] as const;

export type CommercantUpdateInput = Partial<
  Pick<Commercant, (typeof CHAMPS_MODIFIABLES)[number]>
>;

// Le commerçant modifie SA fiche (profil, devise). Server action : appelable
// directement depuis le navigateur, donc l'identifiant doit être celui de la
// session et seuls les champs prévus passent. L'équipe ne passe jamais par
// ici : la RLS de commercants est « propriétaire seul » et la suspension se
// fait par admin_definir_actif (toggleCommercantActif).
export async function updateCommercant(id: string, input: CommercantUpdateInput) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.id !== id) return { error: "Action non autorisée." };

  const champs = Object.fromEntries(
    CHAMPS_MODIFIABLES.filter((champ) => input?.[champ] !== undefined).map((champ) => [
      champ,
      input[champ],
    ]),
  ) as CommercantUpdateInput;

  const { data, error } = await supabase
    .from("commercants")
    .update(champs)
    .eq("id", user.id)
    .select("id");
  if (error) return { error: error.message };
  if (!data || data.length === 0) return { error: "Fiche introuvable." };
  return { error: null };
}
