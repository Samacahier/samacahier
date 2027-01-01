// Code à usage unique qui ouvre le site depuis le téléphone lié.
import { ouvrirBase, comme, verifier, terminer } from "./base-test.mjs";

const db = await ouvrirBase(process.argv[2]);
const A = "10000000-0000-0000-0000-000000000001";
const TEL = "221771234567";
const APPAREIL = "telephone-a-1234";

await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@test');`);
await db.exec(`
  insert into public.commercants (id, nom_commerce) values ('${A}', 'A') on conflict do nothing;
  insert into public.codes_acces (user_id, telephone, code_hash) values ('${A}', '${TEL}', 'x');
  insert into public.appareils (commercant_id, appareil_id) values ('${A}', '${APPAREIL}');
`);

const creer = async (appareil = APPAREIL) => (await db.query(`select * from public.creer_code_web($1, $2)`, [A, appareil])).rows[0];
const entrer = async (code, tel = "77 123 45 67") => (await db.query(`select * from public.verifier_code_web($1, $2)`, [tel, code])).rows[0];
const faux = (code) => (code === "00000000" ? "11111111" : "00000000");

verifier("autre téléphone refusé", (await creer("telephone-b-9999")).erreur, "autre_appareil");
let { code, telephone } = await creer();
verifier("8 chiffres et le numéro", [/^\d{8}$/.test(code), telephone], [true, TEL]);
verifier("mauvais code", (await entrer(faux(code))).erreur, "incorrect");
verifier("bon code", (await entrer(code)).user_id, A);
verifier("une seule fois", (await entrer(code)).erreur, "incorrect");

({ code } = await creer());
for (let i = 0; i < 5; i++) await entrer(faux(code));
verifier("5 erreurs annulent le code", (await entrer(code)).erreur, "incorrect");

({ code } = await creer());
await db.exec(`update public.codes_web set expire_le = now() - interval '1 second'`);
verifier("expiré", (await entrer(code)).erreur, "incorrect");

({ code } = await creer());
await db.exec(`update public.commercants set actif = false where id = '${A}'`);
verifier("suspendu", (await entrer(code)).erreur, "suspendu");
await db.exec(`update public.commercants set actif = true where id = '${A}'`);

({ code } = await creer());
await db.exec(`delete from public.appareils`);
verifier("téléphone délié : code annulé", (await entrer(code)).erreur, "incorrect");

const refus = (promesse) => promesse.then(() => "accepté", (e) => e.message);
for (const [nom, requete] of [
  ["table fermée au client", `select * from public.codes_web`],
  ["création fermée au client", `select public.creer_code_web('${A}', '${APPAREIL}')`],
  ["vérification fermée au client", `select public.verifier_code_web('${TEL}', '12345678')`],
]) verifier(nom, (await refus(comme(db, A, requete))).includes("permission denied"), true);

terminer();
