"use server";

import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rendreEmailHtml } from "@/lib/email/template";
import { envoyerEmail } from "@/lib/email/resend";
import { obtenirOrigineSite } from "@/lib/site-url";
import { verifierCaptcha } from "@/lib/auth/captcha";

// Génère le lien de réinitialisation via l'API admin (service_role) —
// PAS resetPasswordForEmail, qui ferait envoyer l'email par Supabase lui-
// même plutôt que par Resend avec notre gabarit. Le message de retour
// reste générique dans tous les cas (compte trouvé ou non), pour ne pas
// révéler si une adresse est inscrite.
export async function demanderReinitialisationMotDePasse(email: string, jetonCaptcha?: string | null) {
  // Anti-robot (audit 2026-11-08) : sans ce contrôle, l'action pouvait être
  // appelée en boucle pour inonder une boîte mail ou épuiser le quota Resend.
  // Supabase ne vérifie pas le CAPTCHA ici (API admin generateLink).
  if (!(await verifierCaptcha(jetonCaptcha))) {
    return { error: "La vérification anti-robot a échoué. Réessayez." };
  }

  const admin = createAdminClient();
  const origine = await obtenirOrigineSite();

  const { data, error } = await admin.auth.admin.generateLink({
    type: "recovery",
    email,
  });

  if (error) {
    // Adresse non inscrite : cas attendu, pas une panne.
    if (error.status !== 404) {
      console.error("[reset-password] generateLink a échoué :", error.message);
    }
    return { error: null };
  }

  const tokenHash = data.properties?.hashed_token;
  if (!tokenHash) {
    console.error("[reset-password] generateLink n'a renvoyé aucun hashed_token.");
    return { error: null };
  }

  // Lien vers notre route /auth/confirm (vérification côté serveur), et non
  // l'action_link de Supabase, incompatible avec le client PKCE : voir
  // src/app/auth/confirm/route.ts.
  const lien = `${origine}/auth/confirm?${new URLSearchParams({
    token_hash: tokenHash,
    type: "recovery",
    next: "/reset-password",
  })}`;

  const html = rendreEmailHtml({
    eyebrow: "Mot de passe oublié",
    titre: "Réinitialisez votre mot de passe",
    intro:
      "Vous avez demandé à réinitialiser le mot de passe de votre compte Sama Cahier. Cliquez sur le bouton ci-dessous pour créer un nouveau mot de passe.",
    bouton: { label: "Créer un nouveau mot de passe →", href: lien },
    pied: "Si vous n'êtes pas à l'origine de cette demande, ignorez simplement cet e-mail.",
  });

  // Envoi APRÈS la réponse (after) : le temps de réponse ne dépend plus de
  // l'existence du compte (sinon l'attente de Resend, présente seulement pour
  // un compte existant, permettait de deviner qui est inscrit — audit).
  after(async () => {
    const envoi = await envoyerEmail({
      to: [email],
      subject: "Réinitialisation de votre mot de passe Sama Cahier",
      html,
    });
    if (envoi.error) {
      console.error("[reset-password] envoi Resend échoué :", envoi.error);
    }
  });

  return { error: null };
}
