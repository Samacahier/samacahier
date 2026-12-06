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
 * @param {Headers} entetes
 * @param {string} [source]
 * @returns {string}
 */
export function choisirIp(entetes, source = "cf-connecting-ip") {
  const xff = (entetes.get("x-forwarded-for") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const dernier = xff.length ? xff[xff.length - 1] : "";
  if (source === "xff-first") return xff[0] ?? "inconnue";
  if (source === "xff-last") return dernier || "inconnue";
  return entetes.get("cf-connecting-ip")?.trim() || dernier || entetes.get("x-real-ip")?.trim() || "inconnue";
}
