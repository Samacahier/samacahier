"use client";

import { useEffect, useRef } from "react";

// CAPTCHA Cloudflare Turnstile (gratuit, sans puzzle pour la plupart des
// visiteurs). Protège l'inscription, la connexion et le mot de passe oublié
// contre les robots : création de faux comptes, essais de mots de passe en
// masse, envoi d'emails en boucle (audit de sécurité 2026-11-08).
//
// Activation en deux temps, sans casser l'existant :
// 1. NEXT_PUBLIC_TURNSTILE_SITE_KEY (et TURNSTILE_SECRET_KEY côté serveur)
//    renseignées → le widget s'affiche et le jeton est envoyé.
// 2. Puis, dans Supabase → Authentication → Attack Protection, activer le
//    CAPTCHA (fournisseur Turnstile, même clé secrète) : Supabase refuse
//    alors toute connexion/inscription sans jeton valide.
// Sans clé (en local par exemple), le composant n'affiche rien.

export const CLE_SITE_TURNSTILE = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
export const captchaActif = CLE_SITE_TURNSTILE !== "";

type TurnstileApi = {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      callback: (jeton: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
      language?: string;
    },
  ) => string;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const URL_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let chargementScript: Promise<void> | null = null;

function chargerScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  if (!chargementScript) {
    chargementScript = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = URL_SCRIPT;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        chargementScript = null;
        reject(new Error("Chargement du CAPTCHA impossible"));
      };
      document.head.appendChild(script);
    });
  }
  return chargementScript;
}

// `onJeton(null)` = pas (ou plus) de jeton valide. Un jeton ne sert qu'une
// fois : après une tentative refusée, remonter le composant (prop `key`)
// pour en obtenir un nouveau.
export default function Turnstile({ onJeton }: { onJeton: (jeton: string | null) => void }) {
  const conteneur = useRef<HTMLDivElement>(null);
  const rappel = useRef(onJeton);
  useEffect(() => {
    rappel.current = onJeton;
  }, [onJeton]);

  useEffect(() => {
    if (!captchaActif || !conteneur.current) return;
    let widgetId: string | null = null;
    let annule = false;

    chargerScript()
      .then(() => {
        if (annule || !conteneur.current || !window.turnstile) return;
        widgetId = window.turnstile.render(conteneur.current, {
          sitekey: CLE_SITE_TURNSTILE,
          language: "fr",
          callback: (jeton) => rappel.current(jeton),
          "expired-callback": () => rappel.current(null),
          "error-callback": () => rappel.current(null),
        });
      })
      .catch(() => rappel.current(null));

    return () => {
      annule = true;
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
    };
  }, []);

  if (!captchaActif) return null;
  return <div ref={conteneur} className="min-h-[65px]" />;
}

export const MESSAGE_CAPTCHA_MANQUANT = "Merci de valider la vérification anti-robot.";
