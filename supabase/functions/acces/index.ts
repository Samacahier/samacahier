// Fonction serveur « acces » : inscription et connexion par numéro + code à 4 chiffres.
// Les codes sont vérifiés en SQL (fonctions réservées au service_role) ; ici on
// ne fait que valider, appliquer le blocage par IP et ouvrir la session.
// Jamais de code, de numéro ni de jeton dans les journaux.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { choisirIp } from "./ip.js";
import { erreur, json, preflight } from "./reponses.ts";

const DOMAINE_TECHNIQUE = "@telephone.sama-cahier.com";
const LIEN_NOUVEAU_CODE = "samacahier://nouveau-code";

const url = Deno.env.get("SUPABASE_URL")!;
const cleAnon = Deno.env.get("SUPABASE_ANON_KEY")!;
const cleService = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const selIp = Deno.env.get("ACCES_SEL_IP") ?? "";
const sourceIp = Deno.env.get("ACCES_IP_SOURCE") ?? "cf-connecting-ip";

const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, cleService, options);

type Corps = Record<string, unknown>;
const texte = (v: unknown) => (typeof v === "string" ? v.trim() : "");

// Empreinte (SHA-256 + sel secret) : on ne garde jamais une IP ni un numéro en clair.
async function empreinte(valeur: string): Promise<string> {
  const octets = new TextEncoder().encode(`${selIp}:${valeur}`);
  const hash = await crypto.subtle.digest("SHA-256", octets);
  return Array.from(new Uint8Array(hash), (o) => o.toString(16).padStart(2, "0")).join("");
}

// Empreinte de l'IP du client, ou null si l'infrastructure n'en donne pas : on
// ne met alors PAS tous les utilisateurs dans un même seau (la limite par IP
// deviendrait globale) ; seules les limites par numéro s'appliquent.
async function empreinteIp(req: Request): Promise<string | null> {
  const ip = choisirIp(req.headers, sourceIp);
  return ip === "inconnue" ? null : await empreinte(ip);
}

// Réserve un essai (atomique côté SQL). false = limite atteinte.
async function reserver(cle: string, limite: number, fenetre: string): Promise<boolean> {
  const { data, error } = await admin.rpc("reserver_essai", { p_cle: cle, p_limite: limite, p_fenetre: fenetre });
  return !error && data === true;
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
    numero_different: 400,
    suspendu: 403,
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

// Un seul téléphone par compte : lie ce téléphone ou le refuse. `reponse` non nul = on s'arrête là.
// `nouveau` : ce téléphone vient d'être lié, les anciennes sessions doivent être coupées.
async function verifierAppareil(userId: string, c: Corps): Promise<{ reponse: Response | null; nouveau: boolean }> {
  const { data, error } = await admin.rpc("lier_appareil", {
    p_user_id: userId,
    p_appareil_id: texte(c.appareil_id),
    p_modele: texte(c.modele).slice(0, 60),
  });
  if (error) {
    return { reponse: error.message === "appareil_requis" ? erreur("appareil_requis", 400) : erreur("erreur_serveur", 500), nouveau: false };
  }
  if (data === "autre_appareil") return { reponse: erreur("autre_appareil", 403), nouveau: false };
  return { reponse: null, nouveau: data === "lie" };
}

const FORME_APPAREIL = /^[A-Za-z0-9-]{8,64}$/;

async function inscription(c: Corps, req: Request): Promise<Response> {
  // Un compte naît lié à un téléphone : sans identifiant, on ne crée rien.
  if (!FORME_APPAREIL.test(texte(c.appareil_id))) return erreur("appareil_requis", 400);
  // Sans IP identifiable, on refuse la création de comptes (pas de frein possible).
  const ipHash = await empreinteIp(req);
  if (!ipHash) return erreur("trop_de_demandes", 429);
  if (!(await reserver(`inscription:${ipHash}`, 20, "1 hour"))) return erreur("trop_de_demandes", 429);

  const prenom = texte(c.prenom), boutique = texte(c.boutique), activite = texte(c.activite);
  for (const v of [prenom, boutique, activite]) {
    if (v.length < 1 || v.length > 60) return erreur("requete_invalide", 400);
  }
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
    // Marque que seule cette fonction peut poser : la base refuse cette adresse
    // technique à toute autre inscription (voir refuser_email_technique).
    app_metadata: { origine: "acces" },
    user_metadata: { nom: prenom, telephone: `+${tel}`, nom_commerce: boutique, activite },
  });
  if (errCreation || !cree.user) {
    // Email technique déjà pris = numéro déjà utilisé.
    return errCreation?.code === "email_exists" ? erreur("numero_deja_utilise", 400) : erreur("erreur_serveur", 500);
  }
  const userId = cree.user.id;

  // Tout échec après la création (renvoyé ou levé) supprime le compte : pas d'orphelin.
  let reussi = false;
  try {
    const { error: errCode } = await admin.rpc("definir_code", { p_user_id: userId, p_telephone: tel, p_code: code });
    if (errCode) return erreurDefinirCode(errCode);
    const app = await verifierAppareil(userId, c);
    if (app.reponse) return app.reponse; // le compte tout neuf est supprimé par le « finally »
    const session = await ouvrirSession(userId);
    if (!session) return erreur("erreur_serveur", 500);
    reussi = true;
    return json({ session });
  } finally {
    if (!reussi) {
      try {
        const { error } = await admin.auth.admin.deleteUser(userId);
        if (error) console.error("nettoyage du compte impossible", error.code ?? error.status);
      } catch {
        console.error("nettoyage du compte impossible");
      }
    }
  }
}

async function connexion(c: Corps, req: Request): Promise<Response> {
  const ipHash = await empreinteIp(req);
  // Un essai est réservé AVANT la vérification (atomique) ; rendu en cas de succès.
  // 60 par heure : des commerçants légitimes partagent parfois la même IP (réseau mobile).
  const cleIp = ipHash ? `connexion:${ipHash}` : null;
  if (cleIp && !(await reserver(cleIp, 60, "1 hour"))) return erreur("trop_de_demandes", 429);

  const { data, error } = await admin.rpc("verifier_code", {
    p_telephone: texte(c.telephone),
    p_code: texte(c.code),
  });
  const ligne = Array.isArray(data) ? data[0] : null;
  if (error || !ligne) return erreur("erreur_serveur", 500);

  const e: string | null = ligne.erreur;
  if (e === "incorrect") return erreur("incorrect", 401);
  if (e?.startsWith("bloque:")) return erreur("bloque", 429, { minutes: Number(e.split(":")[1]) });
  if (e === "suspendu") return erreur("suspendu", 403);
  if (e || !ligne.user_id) return erreur("erreur_serveur", 500);

  // Le code est bon : on vérifie le téléphone (jamais avant, pour ne rien révéler à qui devine).
  const app = await verifierAppareil(ligne.user_id, c);
  if (app.reponse) return app.reponse;
  // Téléphone tout juste lié (premier ou après « délier ») : les anciennes sessions ne valent plus rien.
  if (app.nouveau) await admin.rpc("couper_sessions", { p_user_id: ligne.user_id });

  if (cleIp) await admin.rpc("liberer_essai", { p_cle: cleIp });
  const session = await ouvrirSession(ligne.user_id);
  if (!session) return erreur("erreur_serveur", 500);
  return json({ session, doit_changer: ligne.doit_changer === true });
}

async function definirCode(c: Corps, req: Request): Promise<Response> {
  const jeton = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jeton) return erreur("non_connecte", 401);
  const { data, error } = await admin.auth.getUser(jeton);
  if (error || !data.user) return erreur("non_connecte", 401);

  // Session d'un autre téléphone (lien reçu par email, ancien compte) : refusée, et cette session seule est coupée.
  const app = await verifierAppareil(data.user.id, c);
  if (app.reponse) {
    if (app.reponse.status === 403) await admin.auth.admin.signOut(jeton, "local").catch(() => {});
    return app.reponse;
  }

  // Frein : lier un numéro n'a pas de preuve de possession (pas de SMS), donc on limite.
  const ipHash = await empreinteIp(req);
  if (ipHash && !(await reserver(`definir:${ipHash}`, 20, "1 hour"))) return erreur("trop_de_demandes", 429);
  if (!(await reserver(`definir-user:${data.user.id}`, 10, "1 hour"))) return erreur("trop_de_demandes", 429);

  const { error: errCode } = await admin.rpc("definir_code", {
    p_user_id: data.user.id,
    p_telephone: texte(c.telephone),
    p_code: texte(c.code),
  });
  if (errCode) return erreurDefinirCode(errCode);
  return json({ ok: true });
}

// « Délier » : libère le compte depuis le téléphone lié (jeton de sa session). Toutes les sessions sont coupées.
async function delier(c: Corps, req: Request): Promise<Response> {
  const jeton = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jeton) return erreur("non_connecte", 401);
  const { data, error } = await admin.auth.getUser(jeton);
  if (error || !data.user) return erreur("non_connecte", 401);
  if (!(await reserver(`delier-user:${data.user.id}`, 5, "1 hour"))) return erreur("trop_de_demandes", 429);

  const { data: libre, error: errDelier } = await admin.rpc("delier_appareil", {
    p_user_id: data.user.id,
    p_appareil_id: texte(c.appareil_id),
  });
  if (errDelier) return erreur("erreur_serveur", 500);
  if (libre !== true) return erreur("autre_appareil", 403);
  await admin.rpc("couper_sessions", { p_user_id: data.user.id });
  return json({ ok: true });
}

// Toujours { ok: true } : on ne révèle pas si le numéro existe. Limites : 10 par
// IP et par heure, 1 par numéro et par 15 minutes (sinon on n'envoie rien).
// La recherche et l'envoi se font en arrière-plan : le temps de réponse ne
// distingue pas un compte avec email d'un autre.
async function codeOublieEmail(c: Corps, req: Request): Promise<Response> {
  const tel = await normaliser(c.telephone);
  const ipHash = await empreinteIp(req);
  const autorise = (!ipHash || (await reserver(`email-ip:${ipHash}`, 10, "1 hour"))) &&
    (!tel || (await reserver(`email-num:${await empreinte(tel)}`, 1, "15 minutes")));
  if (tel && autorise) {
    const envoi = envoyerLien(tel).catch(() => console.error("code-oublie-email : envoi impossible"));
    // deno-lint-ignore no-explicit-any
    const rt = (globalThis as any).EdgeRuntime;
    if (rt?.waitUntil) rt.waitUntil(envoi);
    else await envoi;
  }
  return json({ ok: true });
}

async function envoyerLien(tel: string) {
  const { data: ligne } = await admin.from("codes_acces").select("user_id").eq("telephone", tel).maybeSingle();
  if (!ligne) return;
  const { data: u } = await admin.auth.admin.getUserById(ligne.user_id);
  const email = u?.user?.email;
  if (!email || email.endsWith(DOMAINE_TECHNIQUE)) return;
  const anon: SupabaseClient = createClient(url, cleAnon, options);
  await anon.auth.signInWithOtp({ email, options: { emailRedirectTo: LIEN_NOUVEAU_CODE, shouldCreateUser: false } });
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
      case "inscription": return await inscription(corps, req);
      case "connexion": return await connexion(corps, req);
      case "definir-code": return await definirCode(corps, req);
      case "code-oublie-email": return await codeOublieEmail(corps, req);
      case "delier": return await delier(corps, req);
      default: return erreur("requete_invalide", 400);
    }
  } catch {
    console.error("erreur inattendue");
    return erreur("erreur_serveur", 500);
  }
});
