// Essai de la fonction « acces » contre la base Supabase LOCALE.
// Prérequis : `npx supabase start` puis
//   `npx supabase functions serve acces --env-file supabase/functions/.env`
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
async function appeler(corps, { jeton, ip = ipDuRun } = {}) {
  const r = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": ip,
      ...(jeton ? { Authorization: `Bearer ${jeton}` } : { Authorization: `Bearer ${statut.ANON_KEY}` }),
    },
    body: JSON.stringify(corps),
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

  // CORS
  const pre = await fetch(ENDPOINT, { method: "OPTIONS", headers: { Origin: "http://localhost:8081", "Access-Control-Request-Method": "POST" } });
  verifier("CORS : OPTIONS -> 2xx avec origine *", pre.status < 300 && pre.headers.get("access-control-allow-origin") === "*", String(pre.status));
} finally {
  for (const id of comptes) await admin.auth.admin.deleteUser(id);
}
console.log(echecs === 0 ? "\nTout passe." : `\n${echecs} scénario(s) en échec.`);
process.exit(echecs === 0 ? 0 : 1);
