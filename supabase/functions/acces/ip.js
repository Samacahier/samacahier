// (Fichier .js pour pouvoir être testé directement par Node.)
// Choix de l'adresse IP du client, selon la variable ACCES_IP_SOURCE.
// ATTENTION : derrière les relais de Supabase, le PREMIER élément de
// x-forwarded-for est fourni par le client (falsifiable). Par défaut on prend
// donc l'en-tête posé par l'infrastructure (cf-connecting-ip), sinon le
// DERNIER élément de x-forwarded-for. À vérifier sur le projet hébergé au
// déploiement : envoyer une requête avec un faux x-forwarded-for et contrôler
// que l'adresse retenue ne change pas.
//   cf-connecting-ip (défaut) : cf-connecting-ip, sinon dernier xff, sinon x-real-ip
//   xff-last  : dernier élément de x-forwarded-for
//   xff-first : premier élément (UNIQUEMENT pour le script d'essai local)

/**
 * IPv6 : un client contrôle souvent tout un préfixe /64, donc des milliards
 * d'adresses. On ne garde que les 4 premiers groupes (le /64) pour que la
 * limite par IP ne soit pas contournable. IPv4 et « ::ffff:a.b.c.d » : l'IPv4.
 * @param {string} ip
 * @returns {string}
 */
export function normaliserIp(ip) {
  const v = ip.trim().replace(/^\[|\]$/g, "").split("%")[0].toLowerCase();
  if (!v.includes(":")) return v || "inconnue";
  const mappee = v.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mappee) return mappee[1];
  const [debut, fin] = v.split("::");
  const tete = debut ? debut.split(":") : [];
  const queue = fin === undefined ? [] : fin ? fin.split(":") : [];
  const trous = fin === undefined ? 0 : Math.max(0, 8 - tete.length - queue.length);
  const groupes = [...tete, ...Array(trous).fill("0"), ...queue].slice(0, 8);
  if (groupes.length < 4 || !groupes.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return v;
  return groupes.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}

/**
 * @param {Headers} entetes
 * @param {string} [source]
 * @returns {string}
 */
export function choisirIp(entetes, source = "cf-connecting-ip") {
  const xff = (entetes.get("x-forwarded-for") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const dernier = xff.length ? xff[xff.length - 1] : "";
  /** @type {string} */
  let brute;
  if (source === "xff-first") brute = xff[0] ?? "";
  else if (source === "xff-last") brute = dernier;
  else brute = entetes.get("cf-connecting-ip")?.trim() || dernier || entetes.get("x-real-ip")?.trim() || "";
  return brute ? normaliserIp(brute) : "inconnue";
}
