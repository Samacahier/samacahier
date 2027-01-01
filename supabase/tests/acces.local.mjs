// Essai de la fonction « acces » contre la base Supabase LOCALE.
// Prérequis : `npx supabase start` puis
//   `npx supabase functions serve acces --env-file <fichier>`, le fichier contenant
//   `ACCES_SEL_IP=<valeur quelconque>` et `ACCES_IP_SOURCE=xff-first` (sinon toutes les
//   requêtes partagent l'IP de la passerelle locale et la limite par IP fait échouer l'essai).
// Usage : node supabase/tests/acces.local.mjs
// Refuse de s'exécuter sur autre chose que localhost : jamais en production.
import { execFileSync } from "node:child_process";
import { randomInt, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { choisirIp } from "../functions/acces/ip.js";

const statut = Object.fromEntries(
  execFileSync("npx", ["supabase", "status", "-o", "env"], { encoding: "utf8" })
    .split("\n")
    .map((l) => l.match(/^([A-Z_]+)="?(.*?)"?$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);
const url = statut.API_URL;
if (!url || !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) {
  console.error("Base locale introuvable (ou pas sur localhost) : arrêt.");
  process.exit(1);
}
const admin = createClient(url, statut.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const ENDPOINT = `${url}/functions/v1/acces`;

// Une « adresse IP » propre à cette exécution : les essais ratés ne polluent pas les suivantes.
const ipDuRun = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
// Un compte n'a qu'un téléphone : sauf mention contraire, chaque appel vient de celui-ci.
const APPAREIL = "essai-telephone-principal";
const AUTRE_APPAREIL = "essai-telephone-autre";
async function appeler(corps, { jeton, ip = ipDuRun } = {}) {
  const r = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": ip,
      ...(jeton ? { Authorization: `Bearer ${jeton}` } : { Authorization: `Bearer ${statut.ANON_KEY}` }),
    },
    body: JSON.stringify({ appareil_id: APPAREIL, ...corps }),
  });
  return { statut: r.status, corps: await r.json().catch(() => null) };
}

let echecs = 0;
function verifier(nom, condition, detail = "") {
  console.log(`${condition ? "OK  " : "ECHEC"} ${nom}${condition ? "" : ` -> ${detail}`}`);
  if (!condition) echecs++;
}
const numero = () => `77${String(randomInt(0, 10_000_000)).padStart(7, "0")}`;
const comptes = [];

try {
  const tel = numero();
  const profil = { prenom: "Awa Test", boutique: "Boutique Awa", activite: "Alimentation générale" };

  // Validations d'inscription (aucun compte créé)
  let r = await appeler({ action: "inscription", telephone: "12345", code: "4821", ...profil });
  verifier("inscription : numéro invalide -> 400", r.statut === 400 && r.corps?.erreur === "numero_invalide", JSON.stringify(r));
  r = await appeler({ action: "inscription", telephone: tel, code: "48a1", ...profil });
  verifier("inscription : code mal formé -> 400", r.statut === 400 && r.corps?.erreur === "code_invalide", JSON.stringify(r));
  r = await appeler({ action: "inscription", telephone: tel, code: "1234", ...profil });
  verifier("inscription : code trop simple -> 400", r.statut === 400 && r.corps?.erreur === "code_trop_simple", JSON.stringify(r));

  // Inscription
  r = await appeler({ action: "inscription", telephone: tel, code: "4821", ...profil });
  verifier("inscription : OK avec session", r.statut === 200 && r.corps?.session?.access_token && r.corps?.session?.refresh_token, JSON.stringify(r).slice(0, 120));
  const jetonInscription = r.corps?.session?.access_token;
  const { data: u } = await admin.auth.getUser(jetonInscription);
  const userId = u?.user?.id;
  if (userId) comptes.push(userId);
  verifier("inscription : jeton valide, email technique", u?.user?.email === `221${tel}@telephone.sama-cahier.com`, u?.user?.email);
  const { data: commercant } = await admin.from("commercants").select("nom_commerce").eq("id", userId).maybeSingle();
  verifier("inscription : commerçant créé par le déclencheur", commercant?.nom_commerce === "Boutique Awa", JSON.stringify(commercant));

  // Numéro déjà utilisé, sans compte orphelin
  const { data: avant } = await admin.auth.admin.listUsers({ perPage: 1000 });
  r = await appeler({ action: "inscription", telephone: `+221 ${tel}`, code: "4821", ...profil });
  const { data: apres } = await admin.auth.admin.listUsers({ perPage: 1000 });
  verifier("inscription : numéro déjà utilisé -> 400", r.statut === 400 && r.corps?.erreur === "numero_deja_utilise", JSON.stringify(r));
  verifier("inscription : aucun compte orphelin", avant.users.length === apres.users.length);

  // Connexion
  r = await appeler({ action: "connexion", telephone: tel, code: "4821" });
  verifier("connexion : OK avec session et doit_changer=false", r.statut === 200 && r.corps?.session?.access_token && r.corps?.doit_changer === false, JSON.stringify(r).slice(0, 120));
  const { data: u2 } = await admin.auth.getUser(r.corps?.session?.access_token);
  verifier("connexion : jeton valide pour le bon compte", u2?.user?.id === userId);

  // definir-code
  r = await appeler({ action: "definir-code", telephone: tel, code: "9035" }, { jeton: "" });
  verifier("definir-code : clé anon (pas de session) -> 401", r.statut === 401, JSON.stringify(r));
  const r401 = await fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "definir-code", telephone: tel, code: "9035" }) });
  verifier("definir-code : sans en-tête -> 401", r401.status === 401, String(r401.status));
  r = await appeler({ action: "definir-code", telephone: tel, code: "1111" }, { jeton: jetonInscription });
  verifier("definir-code : code trop simple -> 400", r.statut === 400 && r.corps?.erreur === "code_trop_simple", JSON.stringify(r));
  r = await appeler({ action: "definir-code", telephone: tel, code: "9035" }, { jeton: jetonInscription });
  verifier("definir-code : avec session -> ok", r.statut === 200 && r.corps?.ok === true, JSON.stringify(r));
  r = await appeler({ action: "connexion", telephone: tel, code: "4821" });
  verifier("connexion : ancien code refusé -> 401", r.statut === 401 && r.corps?.erreur === "incorrect", JSON.stringify(r));
  r = await appeler({ action: "connexion", telephone: tel, code: "9035" });
  verifier("connexion : nouveau code accepté", r.statut === 200, JSON.stringify(r).slice(0, 80));

  // Un seul téléphone par compte
  {
    const telApp = numero();
    let a = await appeler({ action: "inscription", telephone: telApp, code: "4821", ...profil, appareil_id: "" });
    verifier("appareil : inscription sans téléphone -> 400", a.statut === 400 && a.corps?.erreur === "appareil_requis", JSON.stringify(a));
    a = await appeler({ action: "inscription", telephone: telApp, code: "4821", ...profil });
    const session = a.corps?.session;
    const id = (await admin.auth.getUser(session?.access_token)).data?.user?.id;
    if (id) comptes.push(id);
    a = await appeler({ action: "connexion", telephone: telApp, code: "4821", appareil_id: AUTRE_APPAREIL });
    verifier("appareil : bon code sur un autre téléphone -> 403", a.statut === 403 && a.corps?.erreur === "autre_appareil", JSON.stringify(a));
    a = await appeler({ action: "delier", appareil_id: AUTRE_APPAREIL }, { jeton: session?.access_token });
    verifier("appareil : un autre téléphone ne peut pas délier -> 403", a.statut === 403 && a.corps?.erreur === "autre_appareil", JSON.stringify(a));
    a = await appeler({ action: "delier" }, { jeton: session?.access_token });
    verifier("appareil : le téléphone lié se délie", a.statut === 200 && a.corps?.ok === true, JSON.stringify(a));
    const ancienne = createClient(url, statut.ANON_KEY, { auth: { persistSession: false } });
    const { error: coupee } = await ancienne.auth.refreshSession({ refresh_token: session?.refresh_token });
    verifier("appareil : délier coupe les sessions", Boolean(coupee));
    a = await appeler({ action: "connexion", telephone: telApp, code: "4821", appareil_id: AUTRE_APPAREIL });
    verifier("appareil : le nouveau téléphone se connecte après déliement", a.statut === 200, JSON.stringify(a.corps?.erreur));
    a = await appeler({ action: "connexion", telephone: telApp, code: "4821" });
    verifier("appareil : l'ancien téléphone est alors refusé", a.statut === 403 && a.corps?.erreur === "autre_appareil", JSON.stringify(a.corps?.erreur));
  }

  // Blocage après 5 erreurs
  const tel2 = numero();
  r = await appeler({ action: "inscription", telephone: tel2, code: "4821", ...profil });
  const { data: u3 } = await admin.auth.getUser(r.corps?.session?.access_token);
  if (u3?.user?.id) comptes.push(u3.user.id);
  const reponses = [];
  for (let i = 0; i < 5; i++) reponses.push(await appeler({ action: "connexion", telephone: tel2, code: "0001" }));
  verifier("blocage : 5 mauvais codes -> 401 incorrect", reponses.every((x) => x.statut === 401 && x.corps?.erreur === "incorrect"), JSON.stringify(reponses.map((x) => x.statut)));
  r = await appeler({ action: "connexion", telephone: tel2, code: "0001" });
  verifier("blocage : 6e essai -> 429 bloque (15 min)", r.statut === 429 && r.corps?.erreur === "bloque" && r.corps?.minutes === 15, JSON.stringify(r));
  r = await appeler({ action: "connexion", telephone: tel2, code: "4821" });
  verifier("blocage : même le bon code est refusé", r.statut === 429 && r.corps?.erreur === "bloque", JSON.stringify(r));

  // Compte suspendu
  const tel3 = numero();
  r = await appeler({ action: "inscription", telephone: tel3, code: "4821", ...profil });
  const { data: u4 } = await admin.auth.getUser(r.corps?.session?.access_token);
  if (u4?.user?.id) comptes.push(u4.user.id);
  const jetonSuspendu = r.corps?.session?.access_token;
  await admin.from("commercants").update({ actif: false }).eq("id", u4?.user?.id);
  r = await appeler({ action: "connexion", telephone: tel3, code: "4821" });
  verifier("suspendu : connexion -> 403", r.statut === 403 && r.corps?.erreur === "suspendu", JSON.stringify(r));

  // Blocage par IP (60 essais / heure), numéros inconnus
  const ipAttaque = `192.0.2.${randomInt(1, 255)}`;
  let dernier;
  for (let i = 0; i < 60; i++) dernier = await appeler({ action: "connexion", telephone: numero(), code: "4821" }, { ip: ipAttaque });
  verifier("ip : 60 échecs -> toujours 401", dernier.statut === 401, JSON.stringify(dernier));
  r = await appeler({ action: "connexion", telephone: tel, code: "9035" }, { ip: ipAttaque });
  verifier("ip : 61e requête -> 429 trop_de_demandes, même avec le bon code", r.statut === 429 && r.corps?.erreur === "trop_de_demandes", JSON.stringify(r));

  // code-oublie-email
  r = await appeler({ action: "code-oublie-email", telephone: numero() });
  verifier("code-oublie-email : numéro inconnu -> { ok: true }", r.statut === 200 && r.corps?.ok === true, JSON.stringify(r));
  r = await appeler({ action: "code-oublie-email", telephone: tel });
  verifier("code-oublie-email : compte à email technique -> { ok: true }", r.statut === 200 && r.corps?.ok === true, JSON.stringify(r));

  // Ancien compte avec un vrai email : le lien part vraiment
  const emailReel = `ancien-${randomBytes(4).toString("hex")}@test.local`;
  const { data: ancien } = await admin.auth.admin.createUser({ email: emailReel, password: "TestSama2026!", email_confirm: true });
  comptes.push(ancien.user.id);
  const tel4 = numero();
  await admin.rpc("definir_code", { p_user_id: ancien.user.id, p_telephone: tel4, p_code: "4821" });
  r = await appeler({ action: "code-oublie-email", telephone: tel4 });
  verifier("code-oublie-email : ancien compte -> { ok: true }", r.statut === 200 && r.corps?.ok === true, JSON.stringify(r));
  const nbCourriers = async () => {
    const c = await fetch(`http://127.0.0.1:54324/api/v1/search?query=to:${emailReel}`).then((x) => x.json()).catch(() => null);
    return c?.messages?.length ?? 0;
  };
  // L'envoi se fait en arrière-plan : on attend l'arrivée (20 s au plus).
  for (let i = 0; i < 20 && (await nbCourriers()) === 0; i++) await new Promise((res) => setTimeout(res, 1000));
  verifier("code-oublie-email : un email est arrivé dans la boîte locale", (await nbCourriers()) === 1, String(await nbCourriers()));
  r = await appeler({ action: "code-oublie-email", telephone: tel4 });
  await new Promise((res) => setTimeout(res, 15000));
  verifier("code-oublie-email : 2e demande pour ce numéro -> ok:true mais aucun 2e email", r.corps?.ok === true && (await nbCourriers()) === 1, String(await nbCourriers()));
  const ipMail = `198.51.100.${randomInt(1, 255)}`;
  const rs = [];
  for (let i = 0; i < 7; i++) rs.push(await appeler({ action: "code-oublie-email", telephone: numero() }, { ip: ipMail }));
  verifier("code-oublie-email : au-delà de 5 par IP -> toujours ok:true", rs.every((x) => x.statut === 200 && x.corps?.ok === true));

  // Contrôles renforcés
  r = await appeler({ action: "definir-code", telephone: numero(), code: "9035" }, { jeton: jetonInscription });
  verifier("definir-code : autre numéro pour un compte lié -> 400 numero_different", r.statut === 400 && r.corps?.erreur === "numero_different", JSON.stringify(r));
  r = await appeler({ action: "definir-code", telephone: tel3, code: "9035" }, { jeton: jetonSuspendu });
  verifier("definir-code : compte suspendu -> 403", r.statut === 403 && r.corps?.erreur === "suspendu", JSON.stringify(r));
  const ipIns = `203.0.113.${randomInt(1, 255)}`;
  let dr;
  for (let i = 0; i < 20; i++) dr = await appeler({ action: "inscription", telephone: "000", code: "4821", ...profil }, { ip: ipIns });
  verifier("inscription : 20 essais par IP tolérés", dr.statut === 400, JSON.stringify(dr));
  dr = await appeler({ action: "inscription", telephone: numero(), code: "4821", ...profil }, { ip: ipIns });
  verifier("inscription : 21e essai -> 429 trop_de_demandes", dr.statut === 429 && dr.corps?.erreur === "trop_de_demandes", JSON.stringify(dr));
  const ipVal = `203.0.113.${randomInt(1, 255)}`;
  r = await appeler({ action: "inscription", telephone: numero(), code: "4821", ...profil, prenom: "   " }, { ip: ipVal });
  verifier("inscription : prénom vide -> 400 requete_invalide", r.statut === 400 && r.corps?.erreur === "requete_invalide", JSON.stringify(r));
  r = await appeler({ action: "inscription", telephone: numero(), code: "4821", ...profil, boutique: "x".repeat(61) }, { ip: ipVal });
  verifier("inscription : boutique trop longue -> 400", r.statut === 400 && r.corps?.erreur === "requete_invalide", JSON.stringify(r));
  r = await appeler({ action: "inscription", telephone: numero(), code: "4821", ...profil, activite: "" }, { ip: ipVal });
  verifier("inscription : activité vide -> 400", r.statut === 400 && r.corps?.erreur === "requete_invalide", JSON.stringify(r));
  // Valeurs rognées à l'enregistrement
  const telRogne = numero();
  r = await appeler({ action: "inscription", telephone: telRogne, code: "4821", prenom: "  Fatou  ", boutique: " Chez Fatou ", activite: " Couture " }, { ip: ipVal });
  const { data: ur } = await admin.auth.getUser(r.corps?.session?.access_token);
  if (ur?.user?.id) comptes.push(ur.user.id);
  verifier("inscription : valeurs rognées", ur?.user?.user_metadata?.nom === "Fatou" && ur?.user?.user_metadata?.nom_commerce === "Chez Fatou", JSON.stringify(ur?.user?.user_metadata));

  // Limite IP : appels parallèles (jamais plus de 60 passages) ; succès rendus
  const ipPara = `192.0.2.${randomInt(1, 255)}`;
  const para = await Promise.all(Array.from({ length: 80 }, () => appeler({ action: "connexion", telephone: numero(), code: "4821" }, { ip: ipPara })));
  const passes = para.filter((x) => x.statut === 401).length;
  verifier("ip : 80 requêtes parallèles -> 60 passent, 20 refusées", passes === 60 && para.filter((x) => x.statut === 429).length === 20, `401=${passes}`);
  const ipOk = `192.0.2.${randomInt(1, 255)}`;
  const nbEssais = async () => (await admin.from("essais").select("*", { count: "exact", head: true }).like("cle", "connexion:%")).count;
  const avantSucces = await nbEssais();
  let tous = true;
  for (let i = 0; i < 3; i++) tous &&= (await appeler({ action: "connexion", telephone: tel, code: "9035" }, { ip: ipOk })).statut === 200;
  verifier("ip : 3 connexions réussies ne laissent aucun essai compté", tous && (await nbEssais()) === avantSucces, `${avantSucces} -> ${await nbEssais()}`);

  // (Sans IP identifiable : la passerelle locale ajoute toujours une adresse ; ce cas est couvert
  // par ip.test.mjs, qui vérifie que choisirIp renvoie « inconnue » et non un seau commun.)

  // B1 : le compte créé par la fonction porte la marque ; l'inscription publique ne peut pas
  // réserver l'adresse technique d'un numéro.
  const { data: liste } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const compteTel = liste.users.find((u) => u.email === `221${tel}@telephone.sama-cahier.com`);
  verifier("B1: le compte créé par la fonction porte app_metadata.origine=acces", compteTel?.app_metadata?.origine === "acces", JSON.stringify(compteTel?.app_metadata));
  const telSquat = numero();
  const anonClient = createClient(url, statut.ANON_KEY, { auth: { persistSession: false } });
  const squat = await anonClient.auth.signUp({ email: `221${telSquat}@telephone.sama-cahier.com`, password: randomBytes(12).toString("hex") });
  verifier("B1: signUp public sur l'adresse technique refusé", Boolean(squat.error) && !squat.data?.user, JSON.stringify(squat.error?.message));
  r = await appeler({ action: "inscription", telephone: telSquat, code: "4821", ...profil }, { ip: `198.51.100.${randomInt(1, 255)}` });
  verifier("B1: la vraie propriétaire peut toujours s'inscrire", r.statut === 200, JSON.stringify(r).slice(0, 100));
  const { data: ur2 } = await admin.auth.getUser(r.corps?.session?.access_token);
  if (ur2?.user?.id) comptes.push(ur2.user.id);
  const mailOrdinaire = await anonClient.auth.signUp({ email: `awa.${randomBytes(4).toString("hex")}@example.com`, password: randomBytes(12).toString("hex") });
  verifier("B1: l'inscription publique ordinaire (V1) reste possible", !mailOrdinaire.error, JSON.stringify(mailOrdinaire.error?.message));
  if (mailOrdinaire.data?.user?.id) comptes.push(mailOrdinaire.data.user.id);

  // Choix de l'adresse IP (fonction pure)
  const h = (o) => new Headers(o);
  verifier("ip-source : défaut = cf-connecting-ip, xff falsifié ignoré", choisirIp(h({ "cf-connecting-ip": "1.1.1.1", "x-forwarded-for": "6.6.6.6, 2.2.2.2" })) === "1.1.1.1");
  verifier("ip-source : défaut sans cf -> dernier xff", choisirIp(h({ "x-forwarded-for": "6.6.6.6, 2.2.2.2" })) === "2.2.2.2");
  verifier("ip-source : xff-last ignore le premier élément", choisirIp(h({ "x-forwarded-for": "6.6.6.6, 2.2.2.2" }), "xff-last") === "2.2.2.2");
  verifier("ip-source : xff-first (essai local)", choisirIp(h({ "x-forwarded-for": "6.6.6.6, 2.2.2.2" }), "xff-first") === "6.6.6.6");
  verifier("ip-source : x-real-ip en dernier recours", choisirIp(h({ "x-real-ip": "3.3.3.3" })) === "3.3.3.3");

  // Site : code à usage unique donné au téléphone lié
  {
    const telWeb = numero();
    let w = await appeler({ action: "inscription", telephone: telWeb, code: "4821", ...profil });
    const jeton = w.corps?.session?.access_token;
    const id = (await admin.auth.getUser(jeton)).data?.user?.id;
    if (id) comptes.push(id);
    w = await appeler({ action: "code-web", appareil_id: AUTRE_APPAREIL }, { jeton });
    verifier("code-web : autre téléphone -> 403", w.statut === 403 && w.corps?.erreur === "autre_appareil", JSON.stringify(w));
    w = await appeler({ action: "code-web" }, { jeton });
    const codeWeb = w.corps?.code_web;
    verifier("code-web : 8 chiffres", w.statut === 200 && /^\d{8}$/.test(codeWeb ?? ""), String(w.statut));
    w = await appeler({ action: "connexion-web", telephone: telWeb, code: "4821" });
    verifier("connexion-web : le code à 4 chiffres est refusé", w.statut === 401, JSON.stringify(w));
    w = await appeler({ action: "connexion-web", telephone: telWeb, code: codeWeb });
    const s = w.corps?.session?.access_token;
    verifier("connexion-web : session du bon compte", (await admin.auth.getUser(s)).data?.user?.id === id, String(w.statut));
    w = await appeler({ action: "connexion-web", telephone: telWeb, code: codeWeb });
    verifier("connexion-web : une seule fois", w.statut === 401, JSON.stringify(w));
    w = await appeler({ action: "connexion", telephone: telWeb, code: "4821" }, { ip: "10.254.254.9" });
    verifier("le téléphone reste lié", w.statut === 200, String(w.statut));
  }

  // Suppression du compte par le propriétaire
  {
    const ipSup = `203.0.113.${randomInt(1, 255)}`;
    const nouvelleBoutique = async () => {
      const t = numero();
      const a = await appeler({ action: "inscription", telephone: t, code: "4821", ...profil }, { ip: ipSup });
      const jeton = a.corps?.session?.access_token;
      const id = (await admin.auth.getUser(jeton)).data?.user?.id;
      if (id) comptes.push(id);
      return { id, jeton, tel: t };
    };
    const existe = async (id) => Boolean((await admin.auth.admin.getUserById(id)).data?.user);
    const nouvelEmploye = async (boutiqueId) => {
      const email = `employe-${randomBytes(4).toString("hex")}@test.local`;
      const password = randomBytes(12).toString("hex");
      const { data } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      const id = data.user.id;
      comptes.push(id);
      const { error } = await admin.from("equipe_boutique").insert({ user_id: id, commercant_id: boutiqueId, nom: "Vendeur", telephone: numero() });
      if (error) throw new Error(`employé : ${error.message}`);
      const client = createClient(url, statut.ANON_KEY, { auth: { persistSession: false } });
      await admin.from("appareils").insert({ commercant_id: id, appareil_id: APPAREIL });
      const { data: s } = await client.auth.signInWithPassword({ email, password });
      return { id, jeton: s.session?.access_token };
    };

    const a = await nouvelleBoutique();
    let s = await appeler({ action: "supprimer", code: "4821" });
    verifier("supprimer : sans session -> 401", s.statut === 401 && s.corps?.erreur === "non_connecte", JSON.stringify(s));
    s = await appeler({ action: "supprimer", code: "4821", appareil_id: AUTRE_APPAREIL }, { jeton: a.jeton });
    verifier("supprimer : autre téléphone -> 403", s.statut === 403 && s.corps?.erreur === "autre_appareil", JSON.stringify(s));
    s = await appeler({ action: "supprimer", code: "0001" }, { jeton: a.jeton });
    verifier("supprimer : code faux -> 401, le compte reste", s.statut === 401 && s.corps?.erreur === "incorrect" && (await existe(a.id)), JSON.stringify(s));
    for (let i = 0; i < 4; i++) s = await appeler({ action: "supprimer", code: "0001" }, { jeton: a.jeton });
    verifier("supprimer : 5e code faux -> encore incorrect", s.statut === 401 && s.corps?.erreur === "incorrect", JSON.stringify(s));
    s = await appeler({ action: "supprimer", code: "4821" }, { jeton: a.jeton });
    verifier("supprimer : ensuite -> 429 bloque, même avec le bon code", s.statut === 429 && s.corps?.erreur === "bloque" && s.corps?.minutes === 15 && (await existe(a.id)), JSON.stringify(s));
    for (let i = 0; i < 5; i++) s = await appeler({ action: "supprimer", code: "4821" }, { jeton: a.jeton });
    verifier("supprimer : 11e essai dans l'heure -> 429 trop_de_demandes", s.statut === 429 && s.corps?.erreur === "trop_de_demandes", JSON.stringify(s));

    const sansNumero = await nouvelleBoutique();
    await admin.from("codes_acces").delete().eq("user_id", sansNumero.id);
    s = await appeler({ action: "supprimer", code: "4821" }, { jeton: sansNumero.jeton });
    verifier("supprimer : compte sans numéro -> 403 numero_absent", s.statut === 403 && s.corps?.erreur === "numero_absent", JSON.stringify(s));

    const ancienAdmin = await nouvelleBoutique();
    await admin.from("profiles").update({ role: "admin" }).eq("id", ancienAdmin.id);
    s = await appeler({ action: "supprimer", code: "4821" }, { jeton: ancienAdmin.jeton });
    verifier("supprimer : admin historique (profiles.role) -> 403", s.statut === 403 && s.corps?.erreur === "equipe" && (await existe(ancienAdmin.id)), JSON.stringify(s));

    const sansTelephone = await nouvelleBoutique();
    await admin.from("appareils").delete().eq("commercant_id", sansTelephone.id);
    s = await appeler({ action: "supprimer", code: "0001" }, { jeton: sansTelephone.jeton });
    const { data: liaisons } = await admin.from("appareils").select("appareil_id").eq("commercant_id", sansTelephone.id);
    verifier("supprimer : sans téléphone lié, code faux -> 403 et rien n'est lié", s.statut === 403 && s.corps?.erreur === "autre_appareil" && liaisons?.length === 0, JSON.stringify([s, liaisons]));

    const provisoire = await nouvelleBoutique();
    await admin.from("codes_acces").update({ doit_changer: true }).eq("user_id", provisoire.id);
    s = await appeler({ action: "supprimer", code: "4821" }, { jeton: provisoire.jeton });
    verifier("supprimer : code provisoire -> 401, le compte reste", s.statut === 401 && s.corps?.erreur === "incorrect" && (await existe(provisoire.id)), JSON.stringify(s));

    const b = await nouvelleBoutique();
    const employe = await nouvelEmploye(b.id);
    s = await appeler({ action: "supprimer", code: "4821" }, { jeton: employe.jeton });
    verifier("supprimer : employé -> 403", s.statut === 403 && s.corps?.erreur === "employe" && (await existe(employe.id)), JSON.stringify(s));

    const membre = await nouvelleBoutique();
    await admin.from("equipe_admin").insert({ user_id: membre.id, role: "support" });
    s = await appeler({ action: "supprimer", code: "4821" }, { jeton: membre.jeton });
    verifier("supprimer : équipe admin -> 403", s.statut === 403 && s.corps?.erreur === "equipe" && (await existe(membre.id)), JSON.stringify(s));

    const { error: errStock } = await admin.from("stocks").insert({ commercant_id: b.id, nom_article: "Riz", code_produit: "ESSAI-1" });
    // Vente facturée, ligne et crédit : les verrous sur ces tables ne doivent pas bloquer la cascade.
    const inserer = async (table, ligne) => {
      const { data, error } = await admin.from(table).insert({ commercant_id: b.id, ...ligne }).select("id").single();
      if (error) throw new Error(`${table} : ${error.message}`);
      return data.id;
    };
    const vente = await inserer("ventes", { description: "Riz", prix_unitaire: 500, montant_total: 500, statut: "credit" });
    await inserer("vente_lignes", { vente_id: vente, description: "Riz", prix_unitaire: 500 });
    await inserer("creances", { vente_id: vente, client_nom: "Client", montant: 500 });
    await inserer("documents", { vente_id: vente, type: "facture", numero: "F-ESSAI", client_nom: "Client", lignes: [{ description: "Riz", quantite: 1, prix_unitaire: 500 }], total: 500 });
    const image = new Blob(["essai"], { type: "image/png" });
    // Plus d'un lot de 100, et un sous-dossier : tout doit partir.
    const chemins = [
      ["produits", `${b.id}/essai.jpg`],
      ...Array.from({ length: 101 }, (_, i) => ["produits", `${b.id}/lot-${i}.png`]),
      ["logos", `${b.id}/essai.png`],
      ["logos", `${b.id}/anciens/essai.png`],
    ];
    const envois = await Promise.all(chemins.map(([seau, chemin]) => admin.storage.from(seau).upload(chemin, image)));
    const restants = async () => {
      let n = 0;
      for (const seau of ["produits", "logos"]) n += (await admin.storage.from(seau).list(b.id)).data?.length ?? 1;
      return n;
    };
    verifier("supprimer : boutique préparée (produit, photos, logo)", !errStock && envois.every((e) => !e.error), JSON.stringify(errStock ?? envois.find((e) => e.error)?.error));

    s = await appeler({ action: "supprimer", code: "4821" }, { jeton: b.jeton });
    verifier("supprimer : bon code -> ok", s.statut === 200 && s.corps?.ok === true, JSON.stringify(s));
    verifier("supprimer : propriétaire et employé supprimés", !(await existe(b.id)) && !(await existe(employe.id)));
    const { data: restesBoutique } = await admin.from("commercants").select("id").eq("id", b.id);
    const { data: restesStock } = await admin.from("stocks").select("id").eq("commercant_id", b.id);
    verifier("supprimer : boutique et stock effacés", restesBoutique?.length === 0 && restesStock?.length === 0, JSON.stringify([restesBoutique, restesStock]));
    verifier("supprimer : photos et logos effacés", (await restants()) === 0, String(await restants()));
    for (const table of ["ventes", "vente_lignes", "creances", "documents"]) {
      const { data: restes, error } = await admin.from(table).select("id").eq("commercant_id", b.id);
      verifier(`supprimer : ${table} effacés`, !error && restes.length === 0, JSON.stringify(restes ?? error));
    }
    const { data: journal } = await admin.from("admin_logs").select("action, resultat").eq("cible_id", b.id);
    verifier("supprimer : suppression journalisée", journal?.some((l) => l.action === "suppression_compte" && l.resultat === "succes"), JSON.stringify(journal));
  }

  // CORS
  const pre = await fetch(ENDPOINT, { method: "OPTIONS", headers: { Origin: "http://localhost:8081", "Access-Control-Request-Method": "POST" } });
  verifier("CORS : OPTIONS -> 2xx avec origine *", pre.status < 300 && pre.headers.get("access-control-allow-origin") === "*", String(pre.status));
} finally {
  for (const id of comptes) await admin.auth.admin.deleteUser(id);
}
console.log(echecs === 0 ? "\nTout passe." : `\n${echecs} scénario(s) en échec.`);
process.exit(echecs === 0 ? 0 : 1);
