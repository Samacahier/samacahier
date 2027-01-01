// Tests de la validation du défi PKCE de la fonction « acces » (sans réseau ni base).
// Usage : node supabase/tests/defi-pkce.test.mjs
import { createHash } from "node:crypto";
import { corpsEnvoiLien, defiPkceValide } from "../functions/acces/defi.js";

let echecs = 0;
function verifier(nom, obtenu, attendu) {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  console.log(`${ok ? "OK  " : "KO  "} ${nom}${ok ? "" : `: obtenu=${JSON.stringify(obtenu)} attendu=${JSON.stringify(attendu)}`}`);
  if (!ok) echecs++;
}

// Vecteur de la RFC 7636, annexe B : défi S256 de ce vérificateur.
const VERIFICATEUR = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const DEFI = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
verifier("RFC 7636 : le défi du vecteur est bien le SHA-256 du vérificateur", createHash("sha256").update(VERIFICATEUR).digest("base64url"), DEFI);
verifier("défi valide accepté (43 caractères base64url)", defiPkceValide(DEFI), DEFI);
verifier("espaces autour retirés", defiPkceValide(`  ${DEFI}\n`), DEFI);

verifier("absent → null", defiPkceValide(undefined), null);
verifier("null → null", defiPkceValide(null), null);
verifier("pas un texte → null", defiPkceValide(42), null);
verifier("tableau → null", defiPkceValide([DEFI]), null);
verifier("vide → null", defiPkceValide(""), null);
verifier("trop court → null", defiPkceValide(DEFI.slice(0, 42)), null);
verifier("trop long → null", defiPkceValide(`${DEFI}a`), null);
verifier("caractère interdit « + » (base64 classique) → null", defiPkceValide(`${DEFI.slice(0, 42)}+`), null);
verifier("caractère interdit « = » (bourrage) → null", defiPkceValide(`${DEFI.slice(0, 42)}=`), null);
verifier("injection → null", defiPkceValide(`${DEFI.slice(0, 30)}","x":"y`), null);
verifier("saut de ligne au milieu → null", defiPkceValide(`${DEFI.slice(0, 20)}\n${DEFI.slice(21)}`), null);

verifier(
  "corps de l'envoi avec défi : s256, sans création de compte",
  corpsEnvoiLien("a@b.sn", DEFI),
  { email: "a@b.sn", create_user: false, code_challenge: DEFI, code_challenge_method: "s256" },
);

console.log(echecs === 0 ? "\nTOUS LES TESTS PASSENT" : `\n${echecs} TEST(S) EN ÉCHEC`);
process.exit(echecs === 0 ? 0 : 1);
