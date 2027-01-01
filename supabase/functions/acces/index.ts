// Fonction serveur « acces » : inscription et connexion par numéro + code à 4 chiffres.
// Les codes sont vérifiés en SQL (fonctions réservées au service_role) ; ici on
// ne fait que valider, appliquer le blocage par IP et ouvrir la session.
// Jamais de code, de numéro ni de jeton dans les journaux.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { corpsEnvoiLien, defiPkceValide } from "./defi.js";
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

// Traduit le refus renvoyé par verifier_code ; null = code accepté.
function refusCode(ligne: { erreur: string | null; user_id: string | null }): Response | null {
  const e = ligne.erreur;
  if (e === "incorrect") return erreur("incorrect", 401);
  if (e?.startsWith("bloque:")) return erreur("bloque", 429, { minutes: Number(e.split(":")[1]) });
  if (e === "suspendu") return erreur("suspendu", 403);
  if (e || !ligne.user_id) return erreur("erreur_serveur", 500);
  return null;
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

  const refus = refusCode(ligne);
  if (refus) return refus;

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

// Vide le dossier d'un compte dans un bucket, sous-dossiers compris (entrées sans id).
// Borné : on échoue plutôt que de relister sans fin ce que le stockage ne retire pas.
async function viderDossier(bucket: string, dossier: string): Promise<boolean> {
  const stockage = admin.storage.from(bucket);
  let precedent = "";
  for (let passe = 0; passe < 100; passe++) {
    const { data, error } = await stockage.list(dossier, { limit: 100 });
    if (error) return false;
    if (data.length === 0) return true;
    const vu = data.map((e) => e.name).join("/");
    if (vu === precedent) return false;
    precedent = vu;
    for (const sous of data.filter((e) => e.id === null)) {
      if (!(await viderDossier(bucket, `${dossier}/${sous.name}`))) return false;
    }
    const fichiers = data.filter((e) => e.id !== null).map((e) => `${dossier}/${e.name}`);
    if (fichiers.length > 0 && (await stockage.remove(fichiers)).error) return false;
  }
  return false;
}

// Une table pas encore déployée vaut « aucune ligne ».
const tableAbsente = (e: { code?: string }) => e.code === "42P01" || e.code === "PGRST205";

// Suppression définitive de la boutique par son propriétaire : la session ne
// suffit pas, il faut aussi le téléphone lié et le code.
async function supprimer(c: Corps, req: Request): Promise<Response> {
  const jeton = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jeton) return erreur("non_connecte", 401);
  const { data, error } = await admin.auth.getUser(jeton);
  if (error || !data.user) return erreur("non_connecte", 401);
  const id = data.user.id;
  // Lecture seule, pas lier_appareil : un code faux ne doit jamais lier un téléphone.
  const appareil = texte(c.appareil_id);
  if (!FORME_APPAREIL.test(appareil)) return erreur("appareil_requis", 400);
  const { data: lie, error: errAppareil } = await admin.from("appareils").select("appareil_id").eq("commercant_id", id).maybeSingle();
  if (errAppareil) return erreur("erreur_serveur", 500);
  if (lie?.appareil_id !== appareil) return erreur("autre_appareil", 403);
  if (!(await reserver(`supprimer-user:${id}`, 10, "1 hour"))) return erreur("trop_de_demandes", 429);

  // L'équipe admin se supprime par SQL (journal et dernier super admin) ;
  // un employé est retiré par le propriétaire de la boutique.
  for (const [table, refus] of [["equipe_admin", "equipe"], ["equipe_boutique", "employe"]]) {
    const { data: ligne, error: errTable } = await admin.from(table).select("user_id").eq("user_id", id).maybeSingle();
    if (errTable && !tableAbsente(errTable)) return erreur("erreur_serveur", 500);
    if (ligne) return erreur(refus, 403);
  }
  // Admins d'avant equipe_admin : seul le rôle du profil les désigne.
  const { data: profil, error: errProfil } = await admin.from("profiles").select("role").eq("id", id).maybeSingle();
  if (errProfil) return erreur("erreur_serveur", 500);
  if (profil?.role === "admin") return erreur("equipe", 403);

  const { data: acces, error: errAcces } = await admin.from("codes_acces").select("telephone, doit_changer").eq("user_id", id).maybeSingle();
  if (errAcces) return erreur("erreur_serveur", 500);
  if (!acces) return erreur("numero_absent", 403);
  // Un code provisoire (donné par le support) n'autorise pas une suppression définitive.
  if (acces.doit_changer) return erreur("incorrect", 401);
  const { data: verif, error: errCode } = await admin.rpc("verifier_code", {
    p_telephone: acces.telephone,
    p_code: texte(c.code),
  });
  const ligne = Array.isArray(verif) ? verif[0] : null;
  if (errCode || !ligne) return erreur("erreur_serveur", 500);
  const refus = refusCode(ligne);
  if (refus) return refus;
  if (ligne.user_id !== id) return erreur("erreur_serveur", 500);

  // Les employés sont lus avant tout effacement : la cascade emporterait la liste.
  const { data: employes, error: errEmployes } = await admin.from("equipe_boutique").select("user_id").eq("commercant_id", id);
  if (errEmployes && !tableAbsente(errEmployes)) return erreur("erreur_serveur", 500);

  // Les fichiers d'abord : une fois le compte supprimé, plus personne ne pourrait relancer.
  for (const bucket of ["produits", "logos"]) {
    if (!(await viderDossier(bucket, id))) return erreur("erreur_serveur", 500);
  }
  for (const userId of [...(employes ?? []).map((e) => e.user_id), id]) {
    const { error: errSuppression } = await admin.auth.admin.deleteUser(userId);
    if (errSuppression) {
      console.error("suppression de compte impossible", errSuppression.code ?? errSuppression.status);
      return erreur("erreur_serveur", 500);
    }
  }

  // Une photo envoyée en arrière-plan a pu arriver pendant la suppression. Le compte
  // n'existe plus : un échec ici ne doit pas faire croire que rien n'a été effacé.
  for (const bucket of ["produits", "logos"]) {
    try {
      if (!(await viderDossier(bucket, id))) console.error("second vidage du stockage incomplet");
    } catch {
      console.error("second vidage du stockage impossible");
    }
  }

  // Même ligne que la suppression depuis le site : seul cible_id garde la trace du compte.
  const { error: errJournal } = await admin.from("admin_logs").insert({
    admin_id: null,
    action: "suppression_compte",
    commercant_id: null,
    cible_type: "boutique",
    cible_id: id,
    resultat: "succes",
    detail: "Suppression de compte par le commerçant lui-même",
  });
  if (errJournal) console.error("journalisation de la suppression impossible", errJournal.code);
  return json({ ok: true });
}

// Code à usage unique affiché par le téléphone lié, pour ouvrir le site.
async function codeWeb(c: Corps, req: Request): Promise<Response> {
  const jeton = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jeton) return erreur("non_connecte", 401);
  const { data, error } = await admin.auth.getUser(jeton);
  if (error || !data.user) return erreur("non_connecte", 401);
  if (!(await reserver(`code-web:${data.user.id}`, 10, "1 hour"))) return erreur("trop_de_demandes", 429);

  const { data: lignes, error: errCode } = await admin.rpc("creer_code_web", {
    p_user_id: data.user.id,
    p_appareil_id: texte(c.appareil_id),
  });
  const ligne = Array.isArray(lignes) ? lignes[0] : null;
  if (errCode || !ligne) return erreur("erreur_serveur", 500);
  if (ligne.erreur) return erreur(ligne.erreur, 403);
  return json({ code_web: ligne.code, telephone: ligne.telephone });
}

// Connexion depuis un navigateur : numéro + ce code. Le téléphone reste le seul
// appareil lié, et le code habituel à 4 chiffres n'ouvre rien ici.
async function connexionWeb(c: Corps, req: Request): Promise<Response> {
  const ipHash = await empreinteIp(req);
  if (ipHash && !(await reserver(`connexion-web:${ipHash}`, 30, "1 hour"))) return erreur("trop_de_demandes", 429);

  const { data, error } = await admin.rpc("verifier_code_web", {
    p_telephone: texte(c.telephone),
    p_code: texte(c.code),
  });
  const ligne = Array.isArray(data) ? data[0] : null;
  if (error || !ligne) return erreur("erreur_serveur", 500);
  if (ligne.erreur === "suspendu") return erreur("suspendu", 403);
  if (ligne.erreur || !ligne.user_id) return erreur("incorrect", 401);

  const session = await ouvrirSession(ligne.user_id);
  if (!session) return erreur("erreur_serveur", 500);
  return json({ session });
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
  // Défi PKCE : absent = application d'avant (envoi inchangé) ; fourni mais mal formé = rien n'est envoyé,
  // et la réponse reste la même (on ne révèle rien).
  const defi = defiPkceValide(c.code_challenge);
  const defiRefuse = c.code_challenge !== undefined && c.code_challenge !== null && defi === null;
  if (tel && autorise && !defiRefuse) {
    const envoi = envoyerLien(tel, defi).catch(() => console.error("code-oublie-email : envoi impossible"));
    // deno-lint-ignore no-explicit-any
    const rt = (globalThis as any).EdgeRuntime;
    if (rt?.waitUntil) rt.waitUntil(envoi);
    else await envoi;
  }
  return json({ ok: true });
}

async function envoyerLien(tel: string, defi: string | null) {
  const { data: ligne } = await admin.from("codes_acces").select("user_id").eq("telephone", tel).maybeSingle();
  if (!ligne) return;
  const { data: u } = await admin.auth.admin.getUserById(ligne.user_id);
  const email = u?.user?.email;
  if (!email || email.endsWith(DOMAINE_TECHNIQUE)) return;
  if (defi) {
    // Le lien ramène seulement un code, qui ne s'échange qu'avec le vérificateur gardé sur le téléphone.
    const r = await fetch(`${url}/auth/v1/otp?redirect_to=${encodeURIComponent(LIEN_NOUVEAU_CODE)}`, {
      method: "POST",
      headers: { apikey: cleAnon, "Content-Type": "application/json" },
      body: JSON.stringify(corpsEnvoiLien(email, defi)),
    });
    if (!r.ok) console.error("code-oublie-email : envoi refusé");
    return;
  }
  // Application d'avant le défi : flux implicite (le lien ramène la session). À fermer une fois les anciennes versions éteintes.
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
      case "supprimer": return await supprimer(corps, req);
      case "code-web": return await codeWeb(corps, req);
      case "connexion-web": return await connexionWeb(corps, req);
      default: return erreur("requete_invalide", 400);
    }
  } catch {
    console.error("erreur inattendue");
    return erreur("erreur_serveur", 500);
  }
});
