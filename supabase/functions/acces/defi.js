// (Fichier .js pour pouvoir être testé directement par Node.)
// Défi PKCE (RFC 7636) fourni par l'application pour le lien « code oublié ».
// Le téléphone garde le vérificateur et n'envoie que son empreinte SHA-256, en base64url sans bourrage :
// 43 caractères exactement. Seul celui qui détient le vérificateur peut échanger le code reçu par email.

const FORME_DEFI = /^[A-Za-z0-9_-]{43}$/;

/**
 * @param {unknown} valeur
 * @returns {string | null} le défi nettoyé, ou null s'il est absent ou mal formé
 */
export function defiPkceValide(valeur) {
  if (typeof valeur !== "string") return null;
  const defi = valeur.trim();
  return FORME_DEFI.test(defi) ? defi : null;
}

/**
 * Corps de la demande d'envoi du lien à /auth/v1/otp : le défi du téléphone, jamais un autre.
 * `supabase-js` côté serveur fabriquerait son propre vérificateur, qui ne servirait à personne.
 * @param {string} email
 * @param {string} defi un défi déjà validé par `defiPkceValide`
 */
export function corpsEnvoiLien(email, defi) {
  return { email, create_user: false, code_challenge: defi, code_challenge_method: "s256" };
}
