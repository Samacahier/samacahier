// Rejoue toutes les migrations sur PGlite (stub du schéma auth/storage de
// Supabase), puis vérifie admin_kpis() et ajuster_stock_quantite().
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import fs from "node:fs";
import path from "node:path";

const dir = process.argv[2];
const db = new PGlite({ extensions: { pgcrypto } });

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb, created_at timestamptz default now(), banned_until timestamptz, last_sign_in_at timestamptz);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth to authenticated, anon;
  grant execute on function auth.uid() to authenticated, anon;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
`);

const fichiers = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
for (const f of fichiers) {
  try {
    await db.exec(fs.readFileSync(path.join(dir, f), "utf8"));
  } catch (e) {
    console.error(`ÉCHEC migration ${f}: ${e.message}`);
    process.exit(1);
  }
}
console.log(`OK ${fichiers.length} migrations appliquées`);

let echecs = 0;
const verifier = (nom, obtenu, attendu) => {
  const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (!ok) echecs++;
  console.log(`${ok ? "OK " : "KO "} ${nom}: obtenu=${JSON.stringify(obtenu)} attendu=${JSON.stringify(attendu)}`);
};

// --- Données : 1 admin + 1500 commerçants (> limite de 1000 de l'API) ---
const ADMIN = "00000000-0000-0000-0000-000000000001";
await db.exec(`
  insert into auth.users (id, email) values ('${ADMIN}', 'admin@test');
  insert into auth.users (id, email)
    select ('10000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'c' || i || '@test'
    from generate_series(1, 1500) i;
`);
await db.exec(`
  insert into public.profiles (id, role, nom) values ('${ADMIN}', 'admin', 'Admin')
    on conflict (id) do update set role = 'admin';
  delete from public.commercants where id = '${ADMIN}';
`);
const nbCommercants = (await db.query(`select count(*)::int n from public.commercants`)).rows[0].n;
if (nbCommercants !== 1500) {
  // Le trigger handle_new_user n'a pas créé les commerçants : on les insère.
  await db.exec(`
    insert into public.commercants (id, nom_commerce)
      select id, 'Boutique ' || email from auth.users where id <> '${ADMIN}'
      on conflict do nothing;
  `);
}
// Inscriptions : 20 récents (3 jours), le reste il y a 60 jours.
// 1200 actifs, 300 désactivés. 1100 commerçants ont une vente il y a 2 jours
// (1 vente de 1000 FCFA chacun, + 400 ventes supplémentaires pour dépasser
// 1000 lignes) ; les 400 autres n'ont aucune activité → inactifs sauf les 20
// récents s'ils en font partie.
await db.exec(`
  with c as (select id, row_number() over (order by id) rn from public.commercants)
  update public.commercants m set
    created_at = case when c.rn <= 20 then now() - interval '3 days' else now() - interval '60 days' end,
    actif = c.rn <= 1200
  from c where c.id = m.id;

  with c as (select id, row_number() over (order by id) rn from public.commercants)
  insert into public.ventes (commercant_id, description, montant_total, prix_unitaire, date_vente, created_at)
    select id, 'v', 1000, 1000, current_date, now() - interval '2 days' from c where rn between 401 and 1500
    union all
    select id, 'v2', 500, 500, current_date, now() - interval '2 days' from c where rn between 401 and 800;
`);

// --- admin_kpis() en tant qu'admin ---
await db.exec(`set role authenticated; select set_config('test.uid', '${ADMIN}', false);`);
const k = (await db.query(`select public.admin_kpis() k`)).rows[0].k;
verifier("total_commercants", k.total_commercants, 1500);
verifier("commercants_actifs", k.commercants_actifs, 1200);
verifier("ca_cumule_mois", Number(k.ca_cumule_mois), 1100 * 1000 + 400 * 500);
verifier("nouveaux_inscrits_7j", k.nouveaux_inscrits_7j, 20);
// Sans activité : rn 1..400 ; parmi eux rn 1..20 inscrits il y a 3 jours.
verifier("inactifs_14j", k.inactifs_14j, 380);
verifier("inscriptions_par_jour (30 jours)", k.inscriptions_par_jour.length, 30);
verifier(
  "inscriptions il y a 3 jours",
  k.inscriptions_par_jour.reduce((s, j) => s + j.count, 0),
  20,
);

// --- Suivi d'activité (évolution n°4) : mêmes données que admin_kpis ---
// rn 1..400 : aucune vente ; parmi eux rn 1..20 inscrits il y a 3 jours.
const cpt = (await db.query(`select public.admin_activite_compteurs() c`)).rows[0].c;
verifier("activité : total", cpt.total, 1500);
verifier("activité : inactifs = inactifs_14j", cpt.inactifs, k.inactifs_14j);
verifier("activité : actifs", cpt.actifs, 1500 - 380);
verifier("activité : jamais vendu", cpt.jamais_vendu, 400);
const pageInactifs = (await db.query(`select * from public.admin_activite_commercants('inactifs', null, 10, 0)`)).rows;
verifier("activité : page de 10 inactifs", pageInactifs.length, 10);
verifier("activité : total renvoyé avec la page", Number(pageInactifs[0].total), 380);
verifier("activité : e-mail du compte lu dans auth.users", /^c\d+@test$/.test(pageInactifs[0].email), true);
verifier("activité : statut", pageInactifs.every((r) => r.statut === "inactif" && r.derniere_vente === null), true);
const recherche = (await db.query(`select email from public.admin_activite_commercants('tous', 'c1499@', 10, 0)`)).rows.map((r) => r.email);
verifier("activité : recherche par e-mail", recherche, ["c1499@test"]);
const joker = (await db.query(`select count(*)::int n from public.admin_activite_commercants('tous', '%', 10000, 0)`)).rows[0].n;
verifier("activité : % cherché littéralement", joker, 0);

// --- admin_kpis() refusé à un commerçant ---
const C1 = "10000000-0000-0000-0000-000000000001";
const C2 = "10000000-0000-0000-0000-000000000002";
await db.exec(`select set_config('test.uid', '${C1}', false);`);
for (const appel of ["public.admin_activite_commercants()", "public.admin_activite_compteurs()"]) {
  try {
    await db.query(`select * from ${appel}`);
    verifier(`${appel} refusé au commerçant`, "autorisé", "refusé");
  } catch {
    verifier(`${appel} refusé au commerçant`, "refusé", "refusé");
  }
}
try {
  await db.query(`select public.admin_kpis()`);
  verifier("admin_kpis refusé au commerçant", "autorisé", "refusé");
} catch {
  verifier("admin_kpis refusé au commerçant", "refusé", "refusé");
}

// --- ajuster_stock_quantite ---
await db.exec(`reset role;`);
const pid = (
  await db.query(
    `insert into public.stocks (commercant_id, nom_article, quantite) values ('${C1}', 'Riz', 10) returning id`,
  )
).rows[0].id;
await db.exec(`set role authenticated; select set_config('test.uid', '${C1}', false);`);
await db.query(`select public.ajuster_stock_quantite($1, -3)`, [pid]);
await db.query(`select public.ajuster_stock_quantite($1, -2.5)`, [pid]);
let q = (await db.query(`select quantite from public.stocks where id = $1`, [pid])).rows[0].quantite;
verifier("stock après -3 et -2.5", Number(q), 4.5);

// Un autre commerçant ne peut pas modifier ce stock (RLS).
await db.exec(`select set_config('test.uid', '${C2}', false);`);
await db.query(`select public.ajuster_stock_quantite($1, -100)`, [pid]);
await db.exec(`reset role;`);
q = (await db.query(`select quantite from public.stocks where id = $1`, [pid])).rows[0].quantite;
verifier("stock protégé contre un autre commerçant", Number(q), 4.5);

// anon ne peut pas exécuter les fonctions.
await db.exec(`set role anon;`);
try {
  await db.query(`select public.ajuster_stock_quantite($1, -1)`, [pid]);
  verifier("anon bloqué", "autorisé", "refusé");
} catch {
  verifier("anon bloqué", "refusé", "refusé");
}

await db.exec(`reset role;`);

// --- Codes produit : chaque commerçant a sa propre numérotation ---------
// (erreur signalée en prod : duplicate key "stocks_code_produit_key")
await db.exec(`set role authenticated; select set_config('test.uid', '${C2}', false);`);
await db.query(`insert into public.stocks (commercant_id, nom_article) values ('${C2}', 'Assiette')`);
await db.query(`insert into public.stocks (commercant_id, nom_article) values ('${C2}', 'Verre')`);
await db.exec(`select set_config('test.uid', '${C1}', false);`);
await db.query(`insert into public.stocks (commercant_id, nom_article) values ('${C1}', 'Sucre')`);
await db.exec(`reset role;`);
const codes = (
  await db.query(
    `select commercant_id, code_produit from public.stocks where commercant_id in ('${C1}', '${C2}') order by commercant_id, code_produit`,
  )
).rows.map((r) => `${r.commercant_id.slice(-1)}:${r.code_produit}`);
verifier("codes produit par commerçant", codes, ["1:PRD001", "1:PRD002", "2:PRD001", "2:PRD002"]);

// --- Après PRD999 : PRD1000 (et non PRD100 tronqué → doublon) ---------
// Reproduit le cas réel de "House of Rahma Vaisselles" (PRD100 + PRD999).
await db.query(`insert into public.stocks (commercant_id, nom_article, code_produit) values ('${C2}', 'A', 'PRD100'), ('${C2}', 'B', 'PRD999')`);
await db.exec(`set role authenticated; select set_config('test.uid', '${C2}', false);`);
let nouveauCode;
try {
  nouveauCode = (
    await db.query(`insert into public.stocks (commercant_id, nom_article) values ('${C2}', 'Plat') returning code_produit`)
  ).rows[0].code_produit;
} catch (e) {
  nouveauCode = `ERREUR: ${e.message}`;
}
verifier("code après PRD999", nouveauCode, "PRD1000");
const suivant = (
  await db.query(`insert into public.stocks (commercant_id, nom_article) values ('${C2}', 'Bol') returning code_produit`)
).rows[0].code_produit;
verifier("code suivant", suivant, "PRD1001");
await db.exec(`reset role;`);

// --- Policies réécrites avec (select auth.uid()) ------------------------
const nonOptimisees = (
  await db.query(`select count(*)::int n from pg_policies where schemaname = 'public'
    and (coalesce(qual,'') ~ '[^t] ?auth\\.uid\\(\\)' and coalesce(qual,'') !~* 'select auth\\.uid')`)
).rows[0].n;
verifier("policies RLS optimisées", nonOptimisees, 0);

// --- Escalade de privilèges (audit 2026-11-08) ---------------------------
// 1) Inscription avec { role: 'admin' } dans les métadonnées → commerçant.
const PIRATE = "20000000-0000-0000-0000-000000000001";
await db.query(
  `insert into auth.users (id, email, raw_user_meta_data) values ($1, 'pirate@test', '{"role":"admin","nom_commerce":"Pirate"}'::jsonb)`,
  [PIRATE],
);
const rolePirate = (await db.query(`select role from public.profiles where id = $1`, [PIRATE])).rows[0].role;
verifier("inscription role=admin → commercant", rolePirate, "commercant");
const commercePirate = (await db.query(`select count(*)::int n from public.commercants where id = $1`, [PIRATE])).rows[0].n;
verifier("inscription crée bien la ligne commercants", commercePirate, 1);

// 2) Un commerçant ne peut pas se promouvoir admin.
const tenter = async (sql, params = []) => {
  try { await db.query(sql, params); return "autorisé"; } catch { return "refusé"; }
};
await db.exec(`set role authenticated; select set_config('test.uid', '${C1}', false);`);
verifier("commerçant → role admin sur son profil", await tenter(`update public.profiles set role = 'admin' where id = '${C1}'`), "refusé");
verifier("commerçant modifie son nom de profil", await tenter(`update public.profiles set nom = 'Awa' where id = '${C1}'`), "autorisé");
verifier("is_admin() reste faux", (await db.query(`select public.is_admin() a`)).rows[0].a, false);

// 3) Un commerçant ne peut pas changer son propre statut actif.
verifier("commerçant → actif sur sa fiche", await tenter(`update public.commercants set actif = not actif where id = '${C1}'`), "refusé");
verifier("commerçant modifie le nom de son commerce", await tenter(`update public.commercants set nom_commerce = 'Boutique Awa' where id = '${C1}'`), "autorisé");

// L'admin garde la main sur les deux.
await db.exec(`select set_config('test.uid', '${ADMIN}', false);`);
verifier("admin désactive un commerçant", await tenter(`update public.commercants set actif = false where id = '${C1}'`), "autorisé");
verifier("admin réactive un commerçant", await tenter(`update public.commercants set actif = true where id = '${C1}'`), "autorisé");
await db.exec(`reset role;`);

// --- Failles moyennes (audit 2026-11-08, migration 20261209194940) ------
// a) Lien caisse/créance vers la vente d'un AUTRE commerçant : refusé.
const venteC2 = (
  await db.query(`insert into public.ventes (commercant_id, description, montant_total, prix_unitaire) values ('${C2}', 'vente B', 100, 100) returning id`)
).rows[0].id;
const venteC1 = (
  await db.query(`insert into public.ventes (commercant_id, description, montant_total, prix_unitaire) values ('${C1}', 'vente A', 50, 50) returning id`)
).rows[0].id;
await db.exec(`set role authenticated; select set_config('test.uid', '${C1}', false);`);
verifier("caisse liée à la vente d'un autre commerçant", await tenter(
  `insert into public.caisse (commercant_id, type_mouvement, type_poche, montant, vente_id) values ('${C1}', 'entree', 'caisse', 1, '${venteC2}')`), "refusé");
verifier("créance liée à la vente d'un autre commerçant", await tenter(
  `insert into public.creances (commercant_id, client_nom, montant, vente_id) values ('${C1}', 'x', 1, '${venteC2}')`), "refusé");
verifier("caisse liée à sa propre vente", await tenter(
  `insert into public.caisse (commercant_id, type_mouvement, type_poche, montant, vente_id) values ('${C1}', 'entree', 'caisse', 50, '${venteC1}')`), "autorisé");
verifier("mouvement manuel sans vente", await tenter(
  `insert into public.caisse (commercant_id, type_mouvement, type_poche, montant) values ('${C1}', 'entree', 'caisse', 5)`), "autorisé");

// b) Champs de cycle de vie non modifiables par le commerçant.
verifier("commerçant → admin_notifie", await tenter(`update public.commercants set admin_notifie = not admin_notifie where id = '${C1}'`), "refusé");
verifier("commerçant → created_at", await tenter(`update public.commercants set created_at = now() where id = '${C1}'`), "refusé");

// c) Notification d'inscription : réservée au service_role, une seule fois,
//    seulement pour un compte tout juste créé.
verifier("notification appelée par un commerçant", await tenter(`select * from public.reserver_notification_inscription('${C1}')`), "refusé");
await db.exec(`reset role;`);
const NOUVEAU = "30000000-0000-0000-0000-000000000001";
await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'nouveau@test', '{"nom_commerce":"<b>Boutique</b>"}'::jsonb)`, [NOUVEAU]);
const resa1 = (await db.query(`select * from public.reserver_notification_inscription($1)`, [NOUVEAU])).rows;
verifier("1re réservation : nom stocké renvoyé", resa1.map((r) => r.nom_commerce), ["<b>Boutique</b>"]);
const resa2 = (await db.query(`select * from public.reserver_notification_inscription($1)`, [NOUVEAU])).rows;
verifier("2e réservation refusée (pas de rejeu)", resa2.length, 0);
const resaAncien = (await db.query(`select * from public.reserver_notification_inscription($1)`, [C1])).rows;
verifier("compte ancien : pas de notification", resaAncien.length, 0);
// Nettoyage : ces ventes de test ne doivent pas fausser les totaux vérifiés plus bas.
await db.query(`delete from public.ventes where id in ($1, $2)`, [venteC1, venteC2]);

// --- Améliorations V1 (migration 20261209195029) ------------------------
// Montants négatifs refusés pour toute nouvelle saisie.
await db.exec(`set role authenticated; select set_config('test.uid', '${C1}', false);`);
verifier("vente à montant négatif", await tenter(
  `insert into public.ventes (commercant_id, description, montant_total, prix_unitaire) values ('${C1}', 'x', -1000, 10)`), "refusé");
verifier("vente de quantité 0", await tenter(
  `insert into public.ventes (commercant_id, description, montant_total, prix_unitaire, quantite) values ('${C1}', 'x', 0, 0, 0)`), "refusé");
verifier("dépense négative", await tenter(
  `insert into public.depenses (commercant_id, libelle, montant) values ('${C1}', 'x', -5)`), "refusé");
const venteOk = await tenter(
  `insert into public.ventes (commercant_id, description, montant_total, prix_unitaire) values ('${C1}', 'vente normale', 0, 0)`);
verifier("vente normale à 0 FCFA (cadeau) acceptée", venteOk, "autorisé");
await db.exec(`reset role;`);
await db.query(`delete from public.ventes where description = 'vente normale'`);

// Stockage : plus de listing anonyme ; chacun ne voit que son dossier.
await db.query(`insert into storage.objects (bucket_id, name) values ('logos', '${C1}/a.png'), ('logos', '${C2}/b.png')`);
await db.exec(`grant usage on schema storage to anon, authenticated; grant select on storage.objects to anon, authenticated; grant execute on function storage.foldername(text) to anon, authenticated;`);
await db.exec(`set role anon; select set_config('test.uid', '', false);`);
verifier("anonyme : listing des logos", (await db.query(`select count(*)::int n from storage.objects`)).rows[0].n, 0);
await db.exec(`set role authenticated; select set_config('test.uid', '${C1}', false);`);
verifier("commerçant : voit seulement son dossier", (await db.query(`select name from storage.objects order by name`)).rows.map((r) => r.name), [`${C1}/a.png`]);
await db.exec(`reset role;`);
const bucket = (await db.query(`select file_size_limit, allowed_mime_types from storage.buckets where id = 'logos'`)).rows[0];
verifier("bucket logos : limite 5 Mo et SVG exclu", [Number(bucket.file_size_limit), bucket.allowed_mime_types.includes("image/svg+xml")], [5242880, false]);

// --- Mode maintenance ---------------------------------------------------
await db.exec(`set role anon;`);
const lectureAnon = (await db.query(`select maintenance_active from public.parametres_plateforme`)).rows;
verifier("maintenance lisible par anon", lectureAnon, [{ maintenance_active: false }]);

await db.exec(`set role authenticated; select set_config('test.uid', '${C1}', false);`);
await db.query(`update public.parametres_plateforme set maintenance_active = true where id = 1`);
await db.exec(`reset role;`);
let etat = (await db.query(`select maintenance_active from public.parametres_plateforme`)).rows[0];
verifier("commerçant ne peut pas activer la maintenance", etat.maintenance_active, false);

await db.exec(`set role authenticated; select set_config('test.uid', '${ADMIN}', false);`);
await db.query(`update public.parametres_plateforme set maintenance_active = true, maintenance_message = 'MAJ' where id = 1`);
await db.exec(`reset role;`);
etat = (await db.query(`select maintenance_active from public.parametres_plateforme`)).rows[0];
verifier("admin active la maintenance", etat.maintenance_active, true);

// --- Rapports admin agrégés ---------------------------------------------
await db.exec(`set role authenticated; select set_config('test.uid', '${ADMIN}', false);`);
const parMois = (await db.query(`select mois, ca from public.admin_ca_par_mois(6)`)).rows;
verifier("admin_ca_par_mois : 6 mois", parMois.length, 6);
verifier("admin_ca_par_mois : CA du mois en cours", Number(parMois[5].ca), 1300000);
const parCommercant = (
  await db.query(`select count(*)::int n, sum(ca)::int ca, sum(nombre_ventes)::int nb
    from public.admin_ca_par_commercant(date_trunc('month', current_date)::date, (date_trunc('month', current_date) + interval '1 month')::date)`)
).rows[0];
verifier("admin_ca_par_commercant : tous", parCommercant, { n: 1100, ca: 1300000, nb: 1500 });
const unSeul = (
  await db.query(
    `select ca, nombre_ventes from public.admin_ca_par_commercant(date_trunc('month', current_date)::date, (date_trunc('month', current_date) + interval '1 month')::date, array['10000000-0000-0000-0000-000000000500']::uuid[])`,
  )
).rows.map((r) => [Number(r.ca), Number(r.nombre_ventes)]);
verifier("admin_ca_par_commercant : filtre", unSeul, [[1500, 2]]);

await db.exec(`select set_config('test.uid', '${C1}', false);`);
try {
  await db.query(`select * from public.admin_ca_par_mois(6)`);
  verifier("rapports admin refusés au commerçant", "autorisé", "refusé");
} catch {
  verifier("rapports admin refusés au commerçant", "refusé", "refusé");
}
await db.exec(`reset role;`);

// --- Photos des produits (évolution n°2) ---------------------------------
const bucketProduits = (await db.query(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'produits'`)).rows[0];
verifier("bucket produits public, 5 Mo, sans SVG", [bucketProduits.public, Number(bucketProduits.file_size_limit), bucketProduits.allowed_mime_types.includes("image/svg+xml")], [true, 5242880, false]);
await db.exec(`grant insert, update, delete on storage.objects to authenticated;`);
await db.exec(`set role authenticated; select set_config('test.uid', '${C1}', false);`);
verifier("commerçant : envoie une photo dans son dossier", await tenter(`insert into storage.objects (bucket_id, name) values ('produits', '${C1}/riz.webp')`), "autorisé");
verifier("commerçant : ne peut pas écrire chez un autre", await tenter(`insert into storage.objects (bucket_id, name) values ('produits', '${C2}/pirate.webp')`), "refusé");
await db.exec(`select set_config('test.uid', '${C2}', false);`);
await db.query(`delete from storage.objects where bucket_id = 'produits' and name = '${C1}/riz.webp'`);
await db.exec(`reset role;`);
verifier("photo protégée contre la suppression par un autre", (await db.query(`select count(*)::int n from storage.objects where name = '${C1}/riz.webp'`)).rows[0].n, 1);
await db.exec(`set role authenticated; select set_config('test.uid', '${C1}', false);`);
verifier("commerçant : enregistre la photo sur son produit", await tenter(`update public.stocks set photo_url = 'https://x.supabase.co/storage/v1/object/public/produits/${C1}/riz.webp' where commercant_id = '${C1}'`), "autorisé");
await db.query(`delete from storage.objects where bucket_id = 'produits' and name = '${C1}/riz.webp'`);
await db.exec(`reset role;`);
verifier("commerçant : supprime sa photo", (await db.query(`select count(*)::int n from storage.objects where name = '${C1}/riz.webp'`)).rows[0].n, 0);

console.log(echecs === 0 ? "\nTOUS LES TESTS PASSENT" : `\n${echecs} TEST(S) EN ÉCHEC`);
process.exit(echecs === 0 ? 0 : 1);
