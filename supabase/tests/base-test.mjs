// Amorçage PGlite partagé par les tests SQL de l'espace admin : stub du schéma
// auth/storage de Supabase, rejeu des migrations, usurpation d'un utilisateur.
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import fs from "node:fs";
import path from "node:path";

// `avant` : { "<préfixe de migration>": async (db) => … } exécuté juste avant
// cette migration, pour poser des données qu'elle doit transformer (seed).
export async function ouvrirBase(dossier, { avant = {} } = {}) {
  const db = new PGlite({ extensions: { pgcrypto } });

  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create schema auth; create schema storage;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb, raw_app_meta_data jsonb default '{}'::jsonb, created_at timestamptz default now(), last_sign_in_at timestamptz, banned_until timestamptz, email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon;
    grant execute on function auth.uid() to authenticated, anon;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
    alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
  `);

  const fichiers = fs.readdirSync(dossier).filter((f) => f.endsWith(".sql")).sort();
  for (const f of fichiers) {
    const hook = Object.keys(avant).find((p) => f.startsWith(p));
    if (hook) await avant[hook](db);
    try {
      await db.exec(fs.readFileSync(path.join(dossier, f), "utf8"));
    } catch (e) {
      console.error(`ÉCHEC migration ${f}: ${e.message}`);
      process.exit(1);
    }
  }
  console.log(`OK ${fichiers.length} migrations appliquées`);
  return db;
}

// Exécute `sql` comme l'utilisateur `uid` (null = anonyme) avec le rôle
// authenticated, donc soumis aux RLS et aux droits ; renvoie les lignes.
export async function comme(db, uid, sql, params = []) {
  await db.exec(`set role authenticated; select set_config('test.uid', '${uid ?? ""}', false);`);
  try {
    return (await db.query(sql, params)).rows;
  } finally {
    await db.exec(`reset role; select set_config('test.uid', '', false);`);
  }
}

let echecs = 0;
export function verifier(nom, obtenu, attendu) {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) echecs++;
  console.log(`${ok ? "OK " : "KO "} ${nom}: obtenu=${JSON.stringify(obtenu)} attendu=${JSON.stringify(attendu)}`);
}

export function terminer() {
  if (echecs > 0) {
    console.error(`${echecs} vérification(s) en échec`);
    process.exit(1);
  }
  console.log("Tous les tests passent");
}
