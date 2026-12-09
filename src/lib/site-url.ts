import { headers } from "next/headers";

const ORIGINE_PRODUCTION = "https://www.sama-cahier.com";
const HOTE_LOCAL = /^(localhost|127\.0\.0\.1)(:\d+)?$/;

// Origine du site utilisée dans les liens envoyés par e-mail (réinitialisation
// du mot de passe, notifications admin).
//
// Sécurité (audit 2026-11-08) : l'en-tête Host vient du visiteur. S'y fier
// permettrait d'envoyer à une victime un vrai email de réinitialisation dont
// le lien pointe vers le domaine d'un attaquant (le jeton y fuiterait). Ordre :
// 1. NEXT_PUBLIC_SITE_URL si renseignée (recommandé en production) ;
// 2. sur un aperçu Vercel, l'URL du déploiement (fixée par Vercel, pas par
//    le visiteur) ;
// 3. l'en-tête Host UNIQUEMENT s'il vaut exactement localhost / 127.0.0.1
//    (développement local) ;
// 4. sinon l'adresse officielle du site — jamais un hôte arbitraire.
export async function obtenirOrigineSite(): Promise<string> {
  const configuree = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
  if (configuree) return configuree;

  if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }

  const host = (await headers()).get("host") ?? "";
  if (HOTE_LOCAL.test(host)) return `http://${host}`;

  return ORIGINE_PRODUCTION;
}
