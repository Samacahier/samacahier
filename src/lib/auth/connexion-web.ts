// Connexion avec le code à usage unique affiché par l'application mobile.
import { createClient } from "@/lib/supabase/client";

const MESSAGES: Record<string, string> = {
  incorrect: "Numéro ou code incorrect. Le code ne sert qu'une fois et dure 5 minutes : demandez-en un nouveau.",
  suspendu: "Ce compte a été désactivé. Contactez l'administrateur.",
  trop_de_demandes: "Trop d'essais. Réessayez dans une heure.",
};

/** Ouvre la session dans ce navigateur ; renvoie le message à afficher en cas d'échec. */
export async function connecterAvecApplication(telephone: string, code: string): Promise<string | null> {
  const supabase = createClient();
  const { data, error } = await supabase.functions.invoke("acces", {
    body: { action: "connexion-web", telephone, code: code.replace(/\D/g, "") },
  });
  if (error) {
    const corps = await (error.context as Response | undefined)?.json?.().catch(() => null);
    return MESSAGES[corps?.erreur] ?? "Connexion impossible. Réessayez.";
  }
  const { error: erreurSession } = await supabase.auth.setSession(data.session);
  return erreurSession ? "Connexion impossible. Réessayez." : null;
}
