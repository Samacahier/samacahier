"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCommercant, updateCommercant } from "@/lib/commercants/queries";
import { echapperHtml, rendreEmailHtml } from "@/lib/email/template";
import { envoyerEmail } from "@/lib/email/resend";

async function verifierAdmin(): Promise<{ error: string | null; adminId: string | null }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: "Non authentifié.", adminId: null };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (profile?.role !== "admin") {
    return { error: "Action réservée à l'administrateur.", adminId: null };
  }

  return { error: null, adminId: user.id };
}

// Enregistre une ligne dans le journal d'activité admin (Phase 8,
// Section 4). Appelé après chaque action sensible réussie sur une fiche
// commerçant.
async function enregistrerLog(
  adminId: string,
  action: string,
  commercantId: string | null,
  detail: string,
) {
  const supabase = await createClient();
  await supabase
    .from("admin_logs")
    .insert({ admin_id: adminId, action, commercant_id: commercantId, detail });
}

// Active ou désactive un compte commerçant, journalisé dans admin_logs.
export async function toggleCommercantActif(commercantId: string, actif: boolean) {
  const { error: erreurAuth, adminId } = await verifierAdmin();
  if (erreurAuth || !adminId) return { error: erreurAuth };

  const { error } = await updateCommercant(commercantId, { actif });
  if (error) return { error };

  // Bloque aussi le compte côté Supabase Auth (audit 2026-11-08) : un compte
  // banni ne peut plus se connecter ni renouveler sa session, même en
  // appelant Supabase directement. Réactivation = levée du bannissement.
  const admin = createAdminClient();
  const { error: erreurBan } = await admin.auth.admin.updateUserById(commercantId, {
    ban_duration: actif ? "none" : "876000h",
  });
  if (erreurBan) {
    console.error("[admin] (dé)bannissement du compte échoué :", erreurBan.message);
    return {
      error: `Statut enregistré, mais le blocage de connexion n'a pas pu être ${actif ? "levé" : "appliqué"}. Réessayez.`,
    };
  }

  const commercant = await getCommercant(commercantId);
  await enregistrerLog(
    adminId,
    actif ? "activation" : "desactivation",
    commercantId,
    `${actif ? "Compte réactivé" : "Compte désactivé"} — ${commercant?.nom_commerce ?? commercantId}`,
  );

  return { error: null };
}

// Envoie un email au commerçant (adresse de connexion réelle, récupérée
// via l'API admin) depuis sa fiche, via Resend.
export async function sendCommercantEmail(commercantId: string, objet: string, message: string) {
  const { error: erreurAuth } = await verifierAdmin();
  if (erreurAuth) return { error: erreurAuth };

  const admin = createAdminClient();
  const { data, error: userError } = await admin.auth.admin.getUserById(commercantId);
  if (userError || !data.user?.email) return { error: "Email du commerçant introuvable." };

  const html = rendreEmailHtml({
    eyebrow: "Message de l'administration",
    titre: objet,
    intro: echapperHtml(message).replace(/\n/g, "<br>"),
    pied: "Vous recevez cet e-mail de la part de l'administration de Sama Cahier.",
  });

  return envoyerEmail({ to: [data.user.email], subject: objet, html });
}

export type ReinitialisationCode = {
  error: string | null;
  code?: string;
  telephone?: string; // numéro lié à l'app, 221XXXXXXXXX
  whatsappUrl?: string;
};

// Réinitialise le code de l'app d'un commerçant : code provisoire de 4
// chiffres valable 24 h, renvoyé une seule fois (jamais journalisé ni
// stocké en clair). Journal : écrit par la fonction SQL, sans le code.
export async function reinitialiserCodeApp(commercantId: string): Promise<ReinitialisationCode> {
  const { error: erreurAuth, adminId } = await verifierAdmin();
  if (erreurAuth || !adminId) return { error: erreurAuth };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_reinitialiser_code", {
    p_user_id: commercantId,
    p_liberer_numero: false,
  });
  if (error) {
    return {
      error:
        error.message === "aucun_code"
          ? "Ce commerçant n'a pas encore utilisé l'application."
          : "Impossible de réinitialiser le code.",
    };
  }
  const ligne = data?.[0];
  if (!ligne?.code || !ligne.telephone) return { error: "Impossible de réinitialiser le code." };

// Le journal est écrit par la fonction SQL elle-même (même transaction).
  const message = `Bonjour, voici votre code provisoire Sama Cahier : ${ligne.code}. Il est valable 24 h. À la connexion, l'app vous demandera d'en choisir un nouveau.`;
  const whatsappUrl = `https://wa.me/${ligne.telephone}?text=${encodeURIComponent(message)}`;

  return { error: null, code: ligne.code, telephone: ligne.telephone, whatsappUrl };
}

// Libère le numéro d'un commerçant (supprime son code) : il pourra
// réutiliser ce numéro avec un nouveau compte.
export async function libererNumeroApp(commercantId: string) {
  const { error: erreurAuth, adminId } = await verifierAdmin();
  if (erreurAuth || !adminId) return { error: erreurAuth };

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_reinitialiser_code", {
    p_user_id: commercantId,
    p_liberer_numero: true,
  });
  if (error) {
    return {
      error:
        error.message === "aucun_code"
          ? "Ce commerçant n'a pas encore utilisé l'application."
          : "Impossible de libérer le numéro.",
    };
  }

  return { error: null };
}
