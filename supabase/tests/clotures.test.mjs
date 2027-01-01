// clotures : chaque boutique ne voit et n'écrit que ses comptages.
import { ouvrirBase, comme, verifier, terminer } from "./base-test.mjs";

const db = await ouvrirBase(process.argv[2]);
const A = "10000000-0000-0000-0000-000000000001";
const B = "10000000-0000-0000-0000-000000000002";

await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@test'), ('${B}', 'b@test');`);
await db.exec(`insert into public.commercants (id, nom_commerce) values ('${A}', 'A'), ('${B}', 'B') on conflict do nothing;`);

const essai = (uid, sql) => comme(db, uid, sql).then(() => "ok", (e) => e.code);
const compter = (uid, compte, boutique = uid) =>
  essai(
    uid,
    `insert into public.clotures (commercant_id, jour, compte, attendu) values ('${boutique}', '2026-12-30', ${compte}, 100)
     on conflict (commercant_id, jour) do update set compte = excluded.compte`,
  );

verifier("A compte sa caisse", await compter(A, 500), "ok");
verifier("A recompte : une seule ligne", await compter(A, 700), "ok");
verifier("comptage remplacé", (await db.query(`select count(*)::int n, max(compte)::int c from clotures`)).rows[0], { n: 1, c: 700 });
verifier("B ne peut pas écrire chez A", await compter(B, 1, A), "42501");
verifier("B ne voit rien", await comme(db, B, `select * from public.clotures`), []);
verifier("montant négatif refusé", await compter(B, -1), "23514");
verifier("pas de suppression", await essai(A, `delete from public.clotures`), "42501");

terminer();
