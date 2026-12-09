// Tests de l'extraction d'IP de la fonction « acces » (sans réseau ni base).
// Usage : node supabase/tests/ip.test.mjs
import { choisirIp, normaliserIp } from "../functions/acces/ip.js";

let echecs = 0;
function verifier(nom, obtenu, attendu) {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  console.log(`${ok ? "OK  " : "KO  "} ${nom}${ok ? "" : `: obtenu=${JSON.stringify(obtenu)} attendu=${JSON.stringify(attendu)}`}`);
  if (!ok) echecs++;
}
const h = (o) => new Headers(o);

verifier("IPv4 inchangée", normaliserIp("41.82.10.5"), "41.82.10.5");
verifier("IPv6 : même /64 → même seau", normaliserIp("2001:db8:1:2:aaaa:bbbb:cccc:dddd"), normaliserIp("2001:db8:1:2:1::9"));
verifier("IPv6 : /64 différents → seaux différents", normaliserIp("2001:db8:1:2::1") !== normaliserIp("2001:db8:1:3::1"), true);
verifier("IPv6 compressée développée", normaliserIp("2001:db8::1"), "2001:db8:0:0::/64");
verifier("IPv4 mappée → IPv4", normaliserIp("::ffff:41.82.10.5"), "41.82.10.5");
verifier("IPv6 entre crochets", normaliserIp("[2001:db8:1:2::1]"), "2001:db8:1:2::/64");

verifier("cf-connecting-ip prioritaire", choisirIp(h({ "cf-connecting-ip": "41.82.10.5", "x-forwarded-for": "6.6.6.6, 7.7.7.7" })), "41.82.10.5");
verifier("sans cf : dernier x-forwarded-for (le premier est falsifiable)", choisirIp(h({ "x-forwarded-for": "6.6.6.6, 41.82.10.5" })), "41.82.10.5");
verifier("IPv6 via l'en-tête → /64", choisirIp(h({ "cf-connecting-ip": "2001:db8:1:2:9:9:9:9" })), "2001:db8:1:2::/64");
verifier("aucun en-tête → inconnue (pas de seau commun côté fonction)", choisirIp(h({})), "inconnue");

console.log(echecs === 0 ? "\nTOUS LES TESTS PASSENT" : `\n${echecs} TEST(S) EN ÉCHEC`);
process.exit(echecs === 0 ? 0 : 1);
