"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { messageErreur } from "@/lib/utils/erreurs";
import { getBoutique } from "@/lib/equipe/boutique";
import { DOMAINE_EMPLOYE, DROITS, numeroNormalise, type Droit } from "@/lib/equipe/droits";

type Retour = { error: string | null };
const RESERVE = "Seul le propriétaire gère l'équipe.";
const MOT_DE_PASSE_COURT = "Le mot de passe doit faire au moins 8 caractères.";

const droitsValides = (droits: Droit[]) => DROITS.map((d) => d.valeur).filter((d) => droits.includes(d));

export async function listEquipe() {
  const supabase = await createClient();
  const boutique = await getBoutique();
  if (!boutique?.proprietaire) return [];
  const { data, error } = await supabase.from("equipe_boutique").select("*").eq("commercant_id", boutique.id).order("nom");
  if (error) throw new Error(error.message);
  return data;
}

export async function listJournal(auteurId: string | null) {
  const supabase = await createClient();
  const boutique = await getBoutique();
  if (!boutique?.proprietaire) return [];
  let requete = supabase
    .from("journal_boutique")
    .select("id, auteur_id, action, detail, created_at")
    .eq("commercant_id", boutique.id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (auteurId) requete = requete.eq("auteur_id", auteurId);
  const { data, error } = await requete;
  if (error) throw new Error(error.message);
  return data;
}

export async function ajouterEmploye(input: { nom: string; telephone: string; motDePasse: string; droits: Droit[] }): Promise<Retour> {
  const boutique = await getBoutique();
  if (!boutique?.proprietaire) return { error: RESERVE };
  const nom = input.nom.trim();
  const telephone = numeroNormalise(input.telephone);
  if (!nom) return { error: "Indiquez le nom de l'employé." };
  if (!telephone) return { error: "Indiquez un numéro à 9 chiffres." };
  if (input.motDePasse.length < 8) return { error: MOT_DE_PASSE_COURT };

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email: `${telephone}${DOMAINE_EMPLOYE}`,
    password: input.motDePasse,
    email_confirm: true,
    user_metadata: { nom, telephone },
  });
  if (error || !data.user) {
    return { error: /already|exist/i.test(error?.message ?? "") ? "Ce numéro a déjà un compte employé." : "Le compte n'a pas pu être créé. Réessayez." };
  }

  const { error: erreurEquipe } = await admin
    .from("equipe_boutique")
    .insert({ user_id: data.user.id, commercant_id: boutique.id, nom, telephone, droits: droitsValides(input.droits) });
  if (erreurEquipe) {
    // Sans équipe, le compte ne servirait à rien : on libère le numéro.
    await admin.auth.admin.deleteUser(data.user.id);
    return { error: messageErreur(erreurEquipe, "equipe") };
  }

  revalidatePath("/equipe");
  return { error: null };
}

export async function modifierEmploye(userId: string, champs: { nom?: string; droits?: Droit[]; actif?: boolean }): Promise<Retour> {
  const boutique = await getBoutique();
  if (!boutique?.proprietaire) return { error: RESERVE };
  const supabase = await createClient();
  const { error } = await supabase
    .from("equipe_boutique")
    .update({ ...champs, ...(champs.droits && { droits: droitsValides(champs.droits) }) })
    .eq("user_id", userId)
    .eq("commercant_id", boutique.id);
  if (error) return { error: messageErreur(error, "equipe") };
  revalidatePath("/equipe");
  return { error: null };
}

// L'API d'administration ignore les règles de la base : on vérifie que
// l'employé est bien le nôtre avant de toucher à son compte.
async function estMonEmploye(userId: string): Promise<boolean> {
  const boutique = await getBoutique();
  if (!boutique?.proprietaire) return false;
  const supabase = await createClient();
  const { data } = await supabase
    .from("equipe_boutique")
    .select("user_id")
    .eq("user_id", userId)
    .eq("commercant_id", boutique.id)
    .maybeSingle();
  return Boolean(data);
}

export async function changerMotDePasseEmploye(userId: string, motDePasse: string): Promise<Retour> {
  if (!(await estMonEmploye(userId))) return { error: RESERVE };
  if (motDePasse.length < 8) return { error: MOT_DE_PASSE_COURT };
  const { error } = await createAdminClient().auth.admin.updateUserById(userId, { password: motDePasse });
  return { error: error ? "Le mot de passe n'a pas pu être changé. Réessayez." : null };
}

export async function supprimerEmploye(userId: string): Promise<Retour> {
  if (!(await estMonEmploye(userId))) return { error: RESERVE };
  const { error } = await createAdminClient().auth.admin.deleteUser(userId);
  if (error) return { error: "Le compte n'a pas pu être supprimé. Réessayez." };
  revalidatePath("/equipe");
  return { error: null };
}
