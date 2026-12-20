// Un seul téléphone par compte : rejoue les migrations sur PGlite (en mémoire, jamais la production)
// puis vérifie lier_appareil, delier_appareil, admin_delier_appareil et les droits.
// Usage : node supabase/tests/appareils.test.mjs supabase/migrations
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import fs from "node:fs";
import path from "node:path";

const dir = process.argv[2] ?? "supabase/migrations";
const db = new PGlite({ extensions: { pgcrypto } });

// Même décor que migrations.test.mjs : le schéma auth/storage de Supabase, en minimal.
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb, raw_app_meta_data jsonb default '{}'::jsonb, created_at timestamptz default now(), last_sign_in_at timestamptz, banned_until timestamptz, email_confirmed_at timestamptz);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth to authenticated, anon;
  grant execute on function auth.uid() to authenticated, anon;
  create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null);
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
`);
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
  try {
    await db.exec(fs.readFileSync(path.join(dir, f), "utf8"));
  } catch (e) {
    console.error(`ÉCHEC migration ${f}: ${e.message}`);
    process.exit(1);
  }
}

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@x.test'), ('${B}', 'b@x.test');`);

let echecs = 0;
const verifier = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) echecs++;
  console.log(`${ok ? "OK " : "KO "} ${nom}: obtenu=${JSON.stringify(obtenu)} attendu=${JSON.stringify(attendu)}`);
};
const un = async (sql) => (await db.query(sql)).rows[0];
const erreurDe = async (sql) => {
  try {
    await db.exec(sql);
    return null;
  } catch (e) {
    return e.message;
  }
};

const T1 = "tel-aaaaaaaa-0001";
const T2 = "tel-bbbbbbbb-0002";
const lier = (u, t, m = "Tecno Spark 10") => un(`select public.lier_appareil('${u}', '${t}', '${m}') as r`).then((x) => x.r);

verifier("1er téléphone : lié", await lier(A, T1), "lie");
verifier("même téléphone : identique", await lier(A, T1), "identique");
verifier("autre téléphone : refusé", await lier(A, T2), "autre_appareil");
verifier("le refus ne remplace pas le téléphone lié", (await un(`select appareil_id from public.appareils where commercant_id = '${A}'`)).appareil_id, T1);
verifier("un autre compte n'est pas touché", await lier(B, T2), "lie");

verifier("identifiant trop court : appareil_requis", (await erreurDe(`select public.lier_appareil('${A}', 'abc', 'x')`))?.includes("appareil_requis"), true);
verifier("identifiant absent : appareil_requis", (await erreurDe(`select public.lier_appareil('${A}', null, 'x')`))?.includes("appareil_requis"), true);
verifier("identifiant piégé : appareil_requis", (await erreurDe(`select public.lier_appareil('${A}', 'abcdefgh; drop table x', 'x')`))?.includes("appareil_requis"), true);

const C = "33333333-3333-3333-3333-333333333333";
await db.exec(`insert into auth.users (id, email) values ('${C}', 'c@x.test');`);
await lier(C, "tel-cccccccc-0003", "  ");
verifier("modèle vide : « Téléphone »", (await un(`select modele from public.appareils where commercant_id = '${C}'`)).modele, "Téléphone");
await db.exec(`insert into auth.sessions (user_id) values ('${C}'), ('${C}'), ('${A}');`);
await db.exec(`select public.couper_sessions('${C}')`);
verifier("couper_sessions coupe ce compte", (await un(`select count(*)::int as n from auth.sessions where user_id = '${C}'`)).n, 0);
verifier("…et pas les autres comptes", (await un(`select count(*)::int as n from auth.sessions where user_id = '${A}'`)).n, 1);

verifier("délier depuis un autre téléphone : refusé", (await un(`select public.delier_appareil('${A}', '${T2}') as r`)).r, false);
verifier("…et A est toujours lié", await lier(A, T2), "autre_appareil");
verifier("délier depuis le bon téléphone : libre", (await un(`select public.delier_appareil('${A}', '${T1}') as r`)).r, true);
verifier("après avoir délié, un autre téléphone se lie", await lier(A, T2), "lie");
verifier("délier un compte déjà libre : vrai", (await un(`select public.delier_appareil('${A}', '${T2}') as r`)).r, true);

// Droits : ni anon ni authenticated ne touchent la table ni les fonctions réservées.
for (const role of ["anon", "authenticated"]) {
  await db.exec(`set role ${role}; select set_config('test.uid', '${A}', false);`);
  verifier(`${role} ne lit pas appareils`, (await erreurDe("select * from public.appareils"))?.includes("permission denied"), true);
  verifier(`${role} ne peut pas lier`, (await erreurDe(`select public.lier_appareil('${A}', '${T1}', 'x')`))?.includes("permission denied"), true);
  verifier(`${role} ne peut pas couper les sessions`, (await erreurDe(`select public.couper_sessions('${A}')`))?.includes("permission denied"), true);
  verifier(`${role} ne peut pas délier`, (await erreurDe(`select public.delier_appareil('${A}', '${T1}')`))?.includes("permission denied"), true);
  await db.exec("reset role;");
}

// Support : réservé aux admins.
await db.exec(`set role authenticated; select set_config('test.uid', '${B}', false);`);
verifier("un non-admin ne peut pas délier via le support", (await erreurDe(`select public.admin_delier_appareil('${B}')`))?.includes("interdit"), true);
await db.exec("reset role;");
verifier("l'appareil de B est resté lié", (await un(`select count(*)::int as n from public.appareils where commercant_id = '${B}'`)).n, 1);

// Un compte supprimé emporte sa liaison.
await db.exec(`delete from auth.users where id = '${B}'`);
verifier("supprimer le compte supprime la liaison", (await un(`select count(*)::int as n from public.appareils where commercant_id = '${B}'`)).n, 0);

console.log(echecs === 0 ? "\nTOUT EST OK" : `\n${echecs} ÉCHEC(S)`);
process.exit(echecs === 0 ? 0 : 1);
