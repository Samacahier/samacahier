// Fonction serveur « acces » : inscription et connexion par numéro + code à 4 chiffres.
// Les codes sont vérifiés en SQL (fonctions réservées au service_role) ; ici on
// ne fait que valider, appliquer le blocage par IP et ouvrir la session.
// Jamais de code, de numéro ni de jeton dans les journaux.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { erreur, json, preflight } from "./reponses.ts";

const DOMAINE_TECHNIQUE = "@telephone.sama-cahier.com";
const LIEN_NOUVEAU_CODE = "samacahier://nouveau-code";

const url = Deno.env.get("SUPABASE_URL")!;
const cleAnon = Deno.env.get("SUPABASE_ANON_KEY")!;
const cleService = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const selIp = Deno.env.get("ACCES_SEL_IP") ?? "";

const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, cleService, options);

type Corps = Record<string, unknown>;
const texte = (v: unknown) => (typeof v === "string" ? v.trim() : "");

// Empreinte de l'adresse IP (SHA-256 + sel secret) : on ne garde jamais l'IP elle-même.
async function empreinteIp(req: Request): Promise<string> {
  const ip = (req.headers.get("x-forwarded-for") ?? "inconnue").split(",")[0].trim();
  const octets = new TextEncoder().encode(`${selIp}:${ip}`);
  const hash = await crypto.subtle.digest("SHA-256", octets);
  return Array.from(new Uint8Array(hash), (o) => o.toString(16).padStart(2, "0")).join("");
}

async function normaliser(telephone: unknown): Promise<string | null> {
  const { data } = await admin.rpc("normaliser_telephone", { p: texte(telephone) });
  return typeof data === "string" ? data : null;
}

// Erreurs métier levées par definir_code (message = code), ou course sur l'unicité.
function erreurDefinirCode(e: { message?: string; code?: string }): Response {
  const connues: Record<string, number> = {
    numero_invalide: 400,
    code_invalide: 400,
    code_trop_simple: 400,
    numero_deja_utilise: 400,
  };
  if (e.code === "23505") return erreur("numero_deja_utilise", 400);
  const code = e.message ?? "";
  if (code in connues) return erreur(code, connues[code]);
  console.error("definir_code a échoué", e.code);
  return erreur("erreur_serveur", 500);
}

// Ouvre une session pour cet utilisateur : lien magique généré côté serveur
// (aucun email envoyé), puis échangé contre une vraie session.
async function ouvrirSession(userId: string) {
  const { data: u } = await admin.auth.admin.getUserById(userId);
  const email = u?.user?.email;
  if (!email) return null;
  const { data: lien } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = lien?.properties?.hashed_token;
  if (!tokenHash) return null;
  const anon = createClient(url, cleAnon, options);
  const { data, error } = await anon.auth.verifyOtp({ type: "magiclink", token_hash: tokenHash });
  if (error || !data.session) return null;
  return { access_token: data.session.access_token, refresh_token: data.session.refresh_token };
}

async function inscription(c: Corps): Promise<Response> {
  const tel = await normaliser(c.telephone);
  if (!tel) return erreur("numero_invalide", 400);
  const code = texte(c.code);
  if (!/^\d{4}$/.test(code)) return erreur("code_invalide", 400);
  const { data: simple } = await admin.rpc("code_trop_simple", { p: code });
  if (simple) return erreur("code_trop_simple", 400);

  // Refus anticipé : on ne crée pas de compte pour un numéro déjà lié.
  const { data: existant } = await admin.from("codes_acces").select("user_id").eq("telephone", tel).maybeSingle();
  if (existant) return erreur("numero_deja_utilise", 400);

  const { data: cree, error: errCreation } = await admin.auth.admin.createUser({
    email: `${tel}${DOMAINE_TECHNIQUE}`,
    email_confirm: true,
    user_metadata: {
      nom: texte(c.prenom),
      telephone: `+${tel}`,
      nom_commerce: texte(c.boutique),
      activite: texte(c.activite),
    },
  });
  if (errCreation || !cree.user) {
    // Email technique déjà pris = numéro déjà utilisé.
    return errCreation?.code === "email_exists" ? erreur("numero_deja_utilise", 400) : erreur("erreur_serveur", 500);
  }
  const userId = cree.user.id;

  const { error: errCode } = await admin.rpc("definir_code", { p_user_id: userId, p_telephone: tel, p_code: code });
  if (errCode) {
    await admin.auth.admin.deleteUser(userId); // pas de compte orphelin
    return erreurDefinirCode(errCode);
  }
  const session = await ouvrirSession(userId);
  if (!session) {
    await admin.auth.admin.deleteUser(userId);
    return erreur("erreur_serveur", 500);
  }
  return json({ session });
}

async function connexion(c: Corps, req: Request): Promise<Response> {
  const ipHash = await empreinteIp(req);
  const { data: bloquee } = await admin.rpc("ip_bloquee", { p_ip_hash: ipHash });
  if (bloquee) return erreur("trop_de_demandes", 429);

  const { data, error } = await admin.rpc("verifier_code", {
    p_telephone: texte(c.telephone),
    p_code: texte(c.code),
  });
  const ligne = Array.isArray(data) ? data[0] : null;
  if (error || !ligne) return erreur("erreur_serveur", 500);

  const e: string | null = ligne.erreur;
  if (e === "incorrect") {
    await admin.rpc("noter_echec_ip", { p_ip_hash: ipHash });
    return erreur("incorrect", 401);
  }
  if (e?.startsWith("bloque:")) return erreur("bloque", 429, { minutes: Number(e.split(":")[1]) });
  if (e === "suspendu") return erreur("suspendu", 403);
  if (e || !ligne.user_id) return erreur("erreur_serveur", 500);

  const session = await ouvrirSession(ligne.user_id);
  if (!session) return erreur("erreur_serveur", 500);
  return json({ session, doit_changer: ligne.doit_changer === true });
}

async function definirCode(c: Corps, req: Request): Promise<Response> {
  const jeton = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jeton) return erreur("non_connecte", 401);
  const { data, error } = await admin.auth.getUser(jeton);
  if (error || !data.user) return erreur("non_connecte", 401);

  const { error: errCode } = await admin.rpc("definir_code", {
    p_user_id: data.user.id,
    p_telephone: texte(c.telephone),
    p_code: texte(c.code),
  });
  if (errCode) return erreurDefinirCode(errCode);
  return json({ ok: true });
}

// Toujours { ok: true } : on ne révèle pas si le numéro existe.
async function codeOublieEmail(c: Corps): Promise<Response> {
  try {
    const tel = await normaliser(c.telephone);
    if (tel) {
      const { data: ligne } = await admin.from("codes_acces").select("user_id").eq("telephone", tel).maybeSingle();
      if (ligne) {
        const { data: u } = await admin.auth.admin.getUserById(ligne.user_id);
        const email = u?.user?.email;
        if (email && !email.endsWith(DOMAINE_TECHNIQUE)) {
          const anon: SupabaseClient = createClient(url, cleAnon, options);
          await anon.auth.signInWithOtp({ email, options: { emailRedirectTo: LIEN_NOUVEAU_CODE } });
        }
      }
    }
  } catch {
    console.error("code-oublie-email : envoi impossible");
  }
  return json({ ok: true });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return erreur("methode_non_permise", 405);
  if (!selIp) return erreur("erreur_serveur", 500); // sans sel, pas de blocage par IP : on refuse

  let corps: Corps;
  try {
    corps = await req.json();
  } catch {
    return erreur("requete_invalide", 400);
  }
  try {
    switch (corps.action) {
      case "inscription": return await inscription(corps);
      case "connexion": return await connexion(corps, req);
      case "definir-code": return await definirCode(corps, req);
      case "code-oublie-email": return await codeOublieEmail(corps);
      default: return erreur("requete_invalide", 400);
    }
  } catch {
    console.error("erreur inattendue");
    return erreur("erreur_serveur", 500);
  }
});
