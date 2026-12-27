"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { journaliser } from "@/lib/admin/audit";
import { exigerPermission } from "@/lib/admin/permissions";
import { MESSAGE_MOTIF_REQUIS, motifValide, nettoyerMotif } from "@/lib/admin/motif";
import { echapperHtml, rendreEmailHtml } from "@/lib/email/template";
import { envoyerEmail } from "@/lib/email/resend";

// Active ou désactive un compte commerçant ; motif obligatoire. La fonction
// SQL admin_definir_actif (seule voie pour l'équipe) revérifie permission et
// motif, et journalise le succès dans la même transaction.
export async function toggleCommercantActif(commercantId: string, actif: boolean, motif: string) {
  const motifNet = nettoyerMotif(motif);
  const cible = { type: "boutique", id: commercantId };
  const droit = await exigerPermission("boutiques.suspendre", cible, motifNet);
  if ("error" in droit) return { error: droit.error };
  if (!motifValide(motifNet)) return { error: MESSAGE_MOTIF_REQUIS };
  if (typeof actif !== "boolean") return { error: "Statut invalide." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_definir_actif", {
    p_id: commercantId,
    p_actif: actif,
    p_motif: motifNet,
  });
  // Tout refus de la base arrête ici : le compte Auth n'est jamais banni.
  if (error) {
    if (error.code === "22023") return { error: MESSAGE_MOTIF_REQUIS };
    if (error.code === "42501") {
      return {
        error:
          "Action refusée : votre propre compte et ceux de l'équipe admin ne se suspendent pas depuis la fiche boutique.",
      };
    }
    if (error.code === "P0002") return { error: "Boutique introuvable." };
    return { error: "Impossible de modifier le statut du compte." };
  }

  // Bloque aussi le compte côté Supabase Auth (audit 2026-11-08) : un compte
  // banni ne peut plus se connecter ni renouveler sa session, même en
  // appelant Supabase directement. Réactivation = levée du bannissement.
  const admin = createAdminClient();
  const { error: erreurBan } = await admin.auth.admin.updateUserById(commercantId, {
    ban_duration: actif ? "none" : "876000h",
  });
  if (erreurBan) {
    console.error("[admin] (dé)bannissement du compte échoué :", erreurBan.message);
    await journaliser({
      action: actif ? "activation" : "desactivation",
      cibleType: "boutique",
      cibleId: commercantId,
      resultat: "erreur",
      detail: "Blocage de connexion non appliqué",
      motif: motifNet,
    });
    return {
      error: `Statut enregistré, mais le blocage de connexion n'a pas pu être ${actif ? "levé" : "appliqué"}. Réessayez.`,
    };
  }

  return { error: null };
}

// Envoie un email au commerçant (adresse de connexion réelle, récupérée
// via l'API admin) depuis sa fiche, via Resend.
export async function sendCommercantEmail(commercantId: string, objet: string, message: string) {
  const droit = await exigerPermission("boutiques.voir", { type: "boutique", id: commercantId });
  if ("error" in droit) return { error: droit.error };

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

// Messages de admin_reinitialiser_code (voir 20261226160000).
function messageErreurCode(message: string, parDefaut: string): string {
  if (message === "aucun_code") return "Ce commerçant n'a pas encore utilisé l'application.";
  if (message === "compte_equipe") return "Les comptes de l'équipe admin ne se gèrent pas depuis la fiche boutique.";
  if (message === "motif_requis") return MESSAGE_MOTIF_REQUIS;
  return parDefaut;
}

export type ReinitialisationCode = {
  error: string | null;
  code?: string;
  telephone?: string; // numéro lié à l'app, 221XXXXXXXXX
  whatsappUrl?: string;
};

// Réinitialise le code de l'app d'un commerçant : code provisoire de 4
// chiffres valable 24 h, renvoyé une seule fois (jamais journalisé ni
// stocké en clair). Journal : une ligne écrite par la fonction SQL, avec le
// motif et sans le code.
export async function reinitialiserCodeApp(
  commercantId: string,
  motif: string,
): Promise<ReinitialisationCode> {
  const motifNet = nettoyerMotif(motif);
  const droit = await exigerPermission(
    "comptes.reinitialiser",
    { type: "boutique", id: commercantId },
    motifNet,
  );
  if ("error" in droit) return { error: droit.error };
  if (!motifValide(motifNet)) return { error: MESSAGE_MOTIF_REQUIS };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_reinitialiser_code", {
    p_user_id: commercantId,
    p_liberer_numero: false,
    p_motif: motifNet,
  });
  if (error) return { error: messageErreurCode(error.message, "Impossible de réinitialiser le code.") };
  const ligne = data?.[0];
  if (!ligne?.code || !ligne.telephone) return { error: "Impossible de réinitialiser le code." };

  const message = `Bonjour, voici votre code provisoire Sama Cahier : ${ligne.code}. Il est valable 24 h. À la connexion, l'app vous demandera d'en choisir un nouveau.`;
  const whatsappUrl = `https://wa.me/${ligne.telephone}?text=${encodeURIComponent(message)}`;

  return { error: null, code: ligne.code, telephone: ligne.telephone, whatsappUrl };
}

// Libère le numéro d'un commerçant (supprime son code) : il pourra
// réutiliser ce numéro avec un nouveau compte.
export async function libererNumeroApp(commercantId: string, motif: string) {
  const motifNet = nettoyerMotif(motif);
  const droit = await exigerPermission(
    "comptes.reinitialiser",
    { type: "boutique", id: commercantId },
    motifNet,
  );
  if ("error" in droit) return { error: droit.error };
  if (!motifValide(motifNet)) return { error: MESSAGE_MOTIF_REQUIS };

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_reinitialiser_code", {
    p_user_id: commercantId,
    p_liberer_numero: true,
    p_motif: motifNet,
  });
  if (error) return { error: messageErreurCode(error.message, "Impossible de libérer le numéro.") };

  return { error: null };
}
