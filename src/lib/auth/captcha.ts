// Vérification côté serveur d'un jeton Cloudflare Turnstile, pour les actions
// serveur qui ne passent pas par Supabase Auth (ex. mot de passe oublié, qui
// utilise l'API admin generateLink : Supabase n'y vérifie pas de CAPTCHA).
//
// Sans TURNSTILE_SECRET_KEY (CAPTCHA non configuré, ex. en local), la
// vérification est désactivée et renvoie true.
export async function verifierCaptcha(jeton: string | null | undefined): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (!jeton) return false;

  try {
    const reponse = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: jeton }),
    });
    const resultat = (await reponse.json()) as { success?: boolean };
    return resultat.success === true;
  } catch (erreur) {
    console.error("[captcha] vérification impossible :", erreur);
    return false;
  }
}
