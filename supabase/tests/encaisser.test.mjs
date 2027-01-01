// encaisser_creance() : la dette et la caisse changent ensemble, sous les RLS du commerçant.
import { ouvrirBase, comme, verifier, terminer } from "./base-test.mjs";

const db = await ouvrirBase(process.argv[2]);
const A = "10000000-0000-0000-0000-000000000001";
const B = "10000000-0000-0000-0000-000000000002";
const C = "60000000-0000-0000-0000-000000000001";

await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@test'), ('${B}', 'b@test');`);
await db.exec(`
  insert into public.commercants (id, nom_commerce) values ('${A}', 'A'), ('${B}', 'B') on conflict do nothing;
  insert into public.creances (id, commercant_id, client_nom, montant) values ('${C}', '${A}', 'Awa', 5000);
`);

const payer = (montant, { mode = "especes", jour = null, uid = A } = {}) =>
  comme(db, uid, `select public.encaisser_creance($1, $2, $3, $4::date)`, [C, montant, mode, jour])
    .then(() => "ok", (e) => e.message);
const dette = async () => {
  const c = (await db.query(`select montant_rembourse, statut from creances where id='${C}'`)).rows[0];
  return [Number(c.montant_rembourse), c.statut];
};
const entrees = async () =>
  (await db.query(`select montant, motif, mode_paiement, type_poche, date_mouvement::date::text as jour from caisse where creance_id='${C}' order by date_mouvement`)).rows
    .map((e) => [Number(e.montant), e.motif, e.mode_paiement, e.type_poche, e.jour]);

verifier("paiement partiel daté", await payer(2000, { mode: "mobile_money", jour: "2026-12-20" }), "ok");
verifier("dette", await dette(), [2000, "en_cours"]);
verifier("entrée en caisse", await entrees(), [[2000, "Remboursement Awa — Mobile money", "mobile_money", "caisse", "2026-12-20"]]);
verifier("trop payé refusé", await payer(4000), "Le paiement dépasse ce qui reste à payer.");
verifier("montant nul refusé", await payer(0), "Le montant doit être supérieur à 0.");
verifier("moyen inconnu", await payer(100, { mode: "troc" }), "Moyen de paiement inconnu.");
verifier("date future refusée", await payer(100, { jour: "2099-01-01" }), "La date ne peut pas être dans le futur.");
verifier("crédit d'un autre", await payer(100, { uid: B }), "Crédit introuvable.");
verifier("rien d'écrit", [(await entrees()).length, await dette()], [1, [2000, "en_cours"]]);
verifier("solde du reste", await payer(3000), "ok");
verifier("soldé", await dette(), [5000, "soldee"]);
await comme(db, A, `delete from public.creances where id = '${C}'`);
verifier("supprimer le crédit garde l'argent encaissé", (await db.query(`select count(*)::int n, count(creance_id)::int liees, count(commercant_id)::int boutiques from caisse`)).rows[0], { n: 2, liees: 0, boutiques: 2 });

terminer();
