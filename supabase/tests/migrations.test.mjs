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
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb, raw_app_meta_data jsonb default '{}'::jsonb, created_at timestamptz default now(), last_sign_in_at timestamptz, banned_until timestamptz, email_confirmed_at timestamptz);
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
  insert into public.equipe_admin (user_id, role) values ('${ADMIN}', 'super_admin') on conflict do nothing;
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
// Depuis 20261226140000 : par admin_definir_actif (update direct sans effet).
verifier("admin désactive un commerçant", await tenter(`select public.admin_definir_actif('${C1}', false, 'Contrôle du test')`), "autorisé");
verifier("admin réactive un commerçant", await tenter(`select public.admin_definir_actif('${C1}', true, 'Contrôle du test')`), "autorisé");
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

// Depuis 20261226160000 : plus d'écriture directe, seule voie admin_definir_maintenance.
await db.exec(`set role authenticated; select set_config('test.uid', '${C1}', false);`);
await db.query(`select public.admin_definir_maintenance(true)`).catch(() => {});
await db.exec(`reset role;`);
let etat = (await db.query(`select maintenance_active from public.parametres_plateforme`)).rows[0];
verifier("commerçant ne peut pas activer la maintenance", etat.maintenance_active, false);

await db.exec(`set role authenticated; select set_config('test.uid', '${ADMIN}', false);`);
await db.query(`select public.admin_definir_maintenance(true, 'MAJ')`);
await db.exec(`reset role;`);
etat = (await db.query(`select maintenance_active from public.parametres_plateforme`)).rows[0];
verifier("admin active la maintenance", etat.maintenance_active, true);

// --- Rapports admin agrégés ---------------------------------------------
await db.exec(`set role authenticated; select set_config('test.uid', '${ADMIN}', false);`);
const parMois = (await db.query(`select mois, ca from public.admin_ca_par_mois(6)`)).rows;
verifier("admin_ca_par_mois : 6 mois", parMois.length, 6);
verifier("admin_ca_par_mois : CA du mois en cours", Number(parMois[5].ca), 1300000);
// Montant par boutique : seulement celle ouverte avec un motif (ici la n° 500).
await db.query(`select public.ouvrir_acces_boutique('10000000-0000-0000-0000-000000000500', 'Contrôle des rapports')`);
const parCommercant = (
  await db.query(`select count(*)::int n, sum(ca)::int ca, sum(nombre_ventes)::int nb
    from public.admin_ca_par_commercant(date_trunc('month', current_date)::date, (date_trunc('month', current_date) + interval '1 month')::date)`)
).rows[0];
verifier("admin_ca_par_commercant : tous", parCommercant, { n: 1100, ca: 1500, nb: 1500 });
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

// --- Codes d'accès de l'app (connexion par numéro + code à 4 chiffres) ----
const norm = async (t) => (await db.query(`select public.normaliser_telephone($1) n`, [t])).rows[0].n;
for (const t of ["77 123 45 67", "+221771234567", "00221771234567", "771234567"]) {
  verifier(`codes_acces: normalise « ${t} »`, await norm(t), "221771234567");
}
verifier("codes_acces: refuse un fixe (33…)", await norm("33 123 45 67"), null);
verifier("codes_acces: refuse un numéro trop court", await norm("7712345"), null);

const U1 = "40000000-0000-0000-0000-000000000001";
const U2 = "40000000-0000-0000-0000-000000000002";
await db.query(`insert into auth.users (id, email) values ($1, 'u1@test'), ($2, 'u2@test')`, [U1, U2]);
const msg = async (sql, params = []) => {
  try { await db.query(sql, params); return "ok"; } catch (e) { return e.message; }
};
const verif = async (tel, code) =>
  (await db.query(`select * from public.verifier_code($1, $2)`, [tel, code])).rows[0];

verifier("codes_acces: définir un code", await msg(`select public.definir_code($1, '77 123 45 67', '4829')`, [U1]), "ok");
let r = await verif("771234567", "4829");
verifier("codes_acces: bon code → la ligne", [r.user_id, r.doit_changer, r.erreur], [U1, false, null]);
const hash = (await db.query(`select code_hash from public.codes_acces where user_id = $1`, [U1])).rows[0].code_hash;
verifier("codes_acces: code_hash ≠ code en clair", hash !== "4829" && hash.startsWith("$2"), true);
verifier("codes_acces: téléphone stocké normalisé",
  (await db.query(`select telephone from public.codes_acces where user_id = $1`, [U1])).rows[0].telephone, "221771234567");

verifier("codes_acces: 1234 refusé", await msg(`select public.definir_code($1, '771234567', '1234')`, [U1]), "code_trop_simple");
verifier("codes_acces: 0000 refusé", await msg(`select public.definir_code($1, '771234567', '0000')`, [U1]), "code_trop_simple");
verifier("codes_acces: 12a4 refusé", await msg(`select public.definir_code($1, '771234567', '12a4')`, [U1]), "code_invalide");
verifier("codes_acces: 5 chiffres refusé", await msg(`select public.definir_code($1, '771234567', '48291')`, [U1]), "code_invalide");
verifier("codes_acces: numéro invalide refusé", await msg(`select public.definir_code($1, '331234567', '4829')`, [U1]), "numero_invalide");
verifier("codes_acces: numéro déjà lié à un autre compte", await msg(`select public.definir_code($1, '+221 77 123 45 67', '4829')`, [U2]), "numero_deja_utilise");
verifier("codes_acces: remplacer son propre code", await msg(`select public.definir_code($1, '771234567', '5071')`, [U1]), "ok");
verifier("codes_acces: ancien code refusé après remplacement", (await verif("771234567", "4829")).erreur, "incorrect");
verifier("codes_acces: numéro inconnu → incorrect", (await verif("781112233", "4829")).erreur, "incorrect");

// Blocage : 5 erreurs → 15 min, puis 30 min à la série suivante.
await db.query(`update public.codes_acces set essais_rates = 0, bloque_jusqu_a = null, series_bloquees = 0 where user_id = $1`, [U1]);
for (let i = 1; i <= 5; i++) {
  verifier(`codes_acces: mauvais code n°${i}`, (await verif("771234567", "9999")).erreur, "incorrect");
}
verifier("codes_acces: 6e essai (bon code) bloqué 15 min", (await verif("771234567", "5071")).erreur, "bloque:15");
await db.query(`update public.codes_acces set bloque_jusqu_a = now() - interval '1 minute' where user_id = $1`, [U1]);
for (let i = 1; i <= 5; i++) await verif("771234567", "9999");
verifier("codes_acces: 2e série → 30 min", (await verif("771234567", "5071")).erreur, "bloque:30");
await db.query(`update public.codes_acces set bloque_jusqu_a = now() - interval '1 minute' where user_id = $1`, [U1]);
r = await verif("771234567", "5071");
verifier("codes_acces: blocage échu → bon code accepté", [r.user_id, r.erreur], [U1, null]);
verifier("codes_acces: succès remet les compteurs à 0",
  (await db.query(`select essais_rates, series_bloquees from public.codes_acces where user_id = $1`, [U1])).rows[0],
  { essais_rates: 0, series_bloquees: 0 });

// Code provisoire expiré.
await db.query(`update public.codes_acces set expire_le = now() - interval '1 hour' where user_id = $1`, [U1]);
verifier("codes_acces: code provisoire expiré → incorrect", (await verif("771234567", "5071")).erreur, "incorrect");
await db.query(`update public.codes_acces set expire_le = now() + interval '1 hour' where user_id = $1`, [U1]);
verifier("codes_acces: code provisoire valide accepté", (await verif("771234567", "5071")).erreur, null);
await db.query(`update public.codes_acces set expire_le = null where user_id = $1`, [U1]);

// Suspension.
await db.query(`update auth.users set banned_until = now() + interval '1 day' where id = $1`, [U1]);
verifier("codes_acces: banned_until futur → suspendu", (await verif("771234567", "5071")).erreur, "suspendu");
await db.query(`update auth.users set banned_until = null where id = $1`, [U1]);
await db.query(`update public.commercants set actif = false where id = $1`, [U1]);
verifier("codes_acces: commerçant inactif → suspendu", (await verif("771234567", "5071")).erreur, "suspendu");
await db.query(`update public.commercants set actif = true where id = $1`, [U1]);
verifier("codes_acces: réactivé → accepté", (await verif("771234567", "5071")).erreur, null);

// definir_code : un compte lié garde son numéro ; compte suspendu refusé.
verifier("codes_acces: autre numéro pour un compte déjà lié refusé",
  await msg(`select public.definir_code($1, '761234567', '5071')`, [U1]), "numero_different");
await db.query(`update public.commercants set actif = false where id = $1`, [U1]);
verifier("codes_acces: definir_code refuse un commerçant inactif",
  await msg(`select public.definir_code($1, '771234567', '5071')`, [U1]), "suspendu");
await db.query(`update public.commercants set actif = true where id = $1`, [U1]);
await db.query(`update auth.users set banned_until = now() + interval '1 day' where id = $1`, [U1]);
verifier("codes_acces: definir_code refuse un compte banni",
  await msg(`select public.definir_code($1, '771234567', '5071')`, [U1]), "suspendu");
await db.query(`update auth.users set banned_until = null where id = $1`, [U1]);
verifier("codes_acces: definir_code même numéro ok",
  await msg(`select public.definir_code($1, '771234567', '5071')`, [U1]), "ok");

// reserver_essai : limite par clé et par fenêtre, atomique.
const reserver = async (cle, lim, fen) =>
  (await db.query(`select public.reserver_essai($1, $2, $3::interval) ok`, [cle, lim, fen])).rows[0].ok;
let dernier = true;
for (let i = 1; i <= 20; i++) dernier = await reserver("iphash", 20, "1 hour");
verifier("codes_acces: 20 essais tolérés", dernier, true);
verifier("codes_acces: 21e essai refusé", await reserver("iphash", 20, "1 hour"), false);
verifier("codes_acces: essai refusé non enregistré",
  (await db.query(`select count(*)::int n from public.essais where cle = 'iphash'`)).rows[0].n, 20);
verifier("codes_acces: autre clé non touchée", await reserver("autre", 20, "1 hour"), true);
await db.query(`update public.essais set le = now() - interval '2 hours' where cle = 'iphash'`);
verifier("codes_acces: fenêtre respectée (lignes de 2 h ignorées)", await reserver("iphash", 20, "1 hour"), true);
verifier("codes_acces: fenêtre plus large les compte encore", await reserver("iphash", 20, "3 hours"), false);
await db.query(`update public.essais set le = now() - interval '2 days' where cle = 'autre'`);
await reserver("iphash", 20, "1 hour");
verifier("codes_acces: lignes de plus d'un jour purgées",
  (await db.query(`select count(*)::int n from public.essais where cle = 'autre'`)).rows[0].n, 0);
// Appels parallèles : jamais plus que la limite.
const parallele = await Promise.all(Array.from({ length: 10 }, () => reserver("para", 3, "1 hour")));
verifier("codes_acces: appels parallèles limités à 3", parallele.filter(Boolean).length, 3);
// liberer_essai : supprime une seule ligne (la plus récente).
await db.query(`select public.liberer_essai('para')`);
verifier("codes_acces: liberer_essai retire une ligne",
  (await db.query(`select count(*)::int n from public.essais where cle = 'para'`)).rows[0].n, 2);
verifier("codes_acces: essai libéré réutilisable", await reserver("para", 3, "1 hour"), true);
verifier("codes_acces: puis de nouveau plein", await reserver("para", 3, "1 hour"), false);

// Droits : seules les fonctions serveur (service_role) touchent aux codes.
for (const role of ["anon", "authenticated"]) {
  await db.exec(`set role ${role};`);
  verifier(`codes_acces: ${role} ne lit pas la table`, (await msg(`select * from public.codes_acces`)).includes("permission denied"), true);
  verifier(`codes_acces: ${role} ne lit pas essais`, (await msg(`select * from public.essais`)).includes("permission denied"), true);
  for (const appel of [
    `public.verifier_code('771234567', '5071')`,
    `public.definir_code('${U1}', '771234567', '5071')`,
    `public.reserver_essai('x', 1, '1 hour')`,
    `public.liberer_essai('x')`,
  ]) {
    verifier(`codes_acces: ${role} ne peut pas exécuter ${appel.split("(")[0]}`, (await msg(`select ${appel}`)).includes("permission denied"), true);
  }
  await db.exec(`reset role;`);
}
await db.exec(`set role service_role;`);
verifier("codes_acces: service_role exécute verifier_code", (await verif("771234567", "5071")).erreur, null);
await db.exec(`reset role;`);

// --- Réinitialisation du code par un admin -------------------------------
const reinit = (u, liberer = false) =>
  db.query(`select * from public.admin_reinitialiser_code($1, $2, 'Motif du test')`, [u, liberer]);

await db.exec(`set role authenticated; select set_config('test.uid', '${C1}', false);`);
verifier("codes_acces admin: non-admin refusé", await msg(`select public.admin_reinitialiser_code('${U1}')`), "interdit");
await db.exec(`reset role;`);
await db.exec(`set role anon;`);
verifier("codes_acces admin: anon refusé",
  (await msg(`select public.admin_reinitialiser_code('${U1}')`)).includes("permission denied"), true);
await db.exec(`reset role;`);

await db.exec(`set role authenticated; select set_config('test.uid', '${ADMIN}', false);`);
verifier("codes_acces admin: sans ligne → aucun_code", await msg(`select public.admin_reinitialiser_code('${U2}', false, 'Motif du test')`), "aucun_code");
const codesGeneres = new Set();
for (let i = 0; i < 40; i++) {
  codesGeneres.add((await reinit(U1)).rows[0].code);
}
await db.exec(`reset role;`);
verifier("codes_acces admin: codes de 4 chiffres, jamais trop simples",
  [...codesGeneres].every((c) => /^[0-9]{4}$/.test(c) && !["0000", "1111", "1234", "4321", "2580", "0123", "9876", "9999"].includes(c)), true);
verifier("codes_acces admin: codes variés", codesGeneres.size > 10, true);

await db.exec(`set role authenticated; select set_config('test.uid', '${ADMIN}', false);`);
const premier = (await reinit(U1)).rows[0];
const prov = premier.code;
const telReinit = premier.telephone;
verifier("codes_acces admin: téléphone renvoyé = numéro lié", telReinit, "221771234567");
await db.exec(`reset role;`);
const l = (await db.query(`select expire_le > now() + interval '23 hours' and expire_le <= now() + interval '24 hours' ok from public.codes_acces where user_id = $1`, [U1])).rows[0];
verifier("codes_acces admin: valable 24 h avant son premier usage", l.ok, true);
r = await verif("771234567", prov);
verifier("codes_acces admin: code provisoire → doit_changer", [r.user_id, r.doit_changer, r.erreur], [U1, true, null]);
verifier("codes_acces admin: renvoie le numéro lié au compte", (await db.query(`select telephone from public.codes_acces where user_id = $1`, [U1])).rows[0].telephone, telReinit);
await db.query(`update public.codes_acces set essais_rates = 3, series_bloquees = 2, bloque_jusqu_a = now() + interval '1 hour' where user_id = $1`, [U1]);
await db.exec(`set role authenticated; select set_config('test.uid', '${ADMIN}', false);`);
const prov2 = (await reinit(U1)).rows[0].code;
await db.exec(`reset role;`);
verifier("codes_acces admin: remet les compteurs et le blocage à zéro",
  (await db.query(`select essais_rates, series_bloquees, bloque_jusqu_a from public.codes_acces where user_id = $1`, [U1])).rows[0],
  { essais_rates: 0, series_bloquees: 0, bloque_jusqu_a: null });
verifier("codes_acces admin: ancien code provisoire remplacé", prov === prov2 || (await verif("771234567", prov)).erreur === "incorrect", true);
await db.query(`update public.codes_acces set expire_le = now() - interval '1 minute' where user_id = $1`, [U1]);
verifier("codes_acces admin: provisoire expiré → incorrect", (await verif("771234567", prov2)).erreur, "incorrect");

await db.exec(`set role authenticated; select set_config('test.uid', '${ADMIN}', false);`);
const lib = (await reinit(U1, true)).rows[0];
verifier("codes_acces admin: libérer le numéro → code null, numéro lié", [lib.code, lib.telephone], [null, "221771234567"]);
await db.exec(`reset role;`);
verifier("codes_acces admin: ligne supprimée",
  (await db.query(`select count(*)::int n from public.codes_acces where user_id = $1`, [U1])).rows[0].n, 0);
verifier("codes_acces admin: numéro repris par un autre compte",
  await msg(`select public.definir_code($1, '771234567', '5071')`, [U2]), "ok");


// --- Durcissement (relecture sécurité) -----------------------------------
// B1 : l'adresse technique n'est créable que par la fonction « acces ».
const TECH = "221770001122@telephone.sama-cahier.com";
verifier("B1: inscription publique sur l'adresse technique refusée",
  (await msg(`insert into auth.users (id, email) values (gen_random_uuid(), '${TECH}')`)).includes("email_reserve"), true);
verifier("B1: casse différente refusée aussi",
  (await msg(`insert into auth.users (id, email) values (gen_random_uuid(), '221770001122@Telephone.Sama-Cahier.com')`)).includes("email_reserve"), true);
verifier("B1: métadonnées utilisateur forgées ne suffisent pas",
  (await msg(`insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), '${TECH}', '{"origine":"acces"}'::jsonb)`)).includes("email_reserve"), true);
verifier("B1: la fonction serveur (app_metadata.origine=acces) peut la créer",
  await msg(`insert into auth.users (id, email, raw_app_meta_data) values ('30000000-0000-0000-0000-0000000000a1', '${TECH}', '{"origine":"acces"}'::jsonb)`), "ok");
verifier("B1: changer son e-mail vers une adresse technique refusé",
  (await msg(`update auth.users set email = '221770009999@telephone.sama-cahier.com' where id = '${U2}'`)).includes("email_reserve"), true);
verifier("B1: un e-mail ordinaire reste libre",
  await msg(`insert into auth.users (id, email) values (gen_random_uuid(), 'awa@gmail.com')`), "ok");
verifier("B1: mise à jour sans changement d'e-mail d'un compte technique ok",
  await msg(`update auth.users set email = email, last_sign_in_at = now() where id = '30000000-0000-0000-0000-0000000000a1'`), "ok");

// I3 : liste de codes refusés élargie.
for (const c of ["1212", "1122", "2000", "1990", "2024", "1004", "0852", "1313", "6969", "2468", "1357", "0101", "7777", "1010"]) {
  verifier(`I3: ${c} refusé`, (await db.query(`select public.code_trop_simple($1) r`, [c])).rows[0].r, true);
}
for (const c of ["4829", "5071", "7391", "8264", "1856"]) {
  verifier(`I3: ${c} accepté`, (await db.query(`select public.code_trop_simple($1) r`, [c])).rows[0].r, false);
}

// I1 : un numéro inconnu est bloqué exactement comme un numéro connu.
const inconnu = "761230000";
for (let i = 1; i <= 5; i++) {
  verifier(`I1: numéro inconnu, essai n°${i}`, (await verif(inconnu, "5071")).erreur, "incorrect");
}
verifier("I1: numéro inconnu bloqué 15 min comme un numéro inscrit", (await verif(inconnu, "5071")).erreur, "bloque:15");
await db.query(`update public.essais set le = now() - interval '16 minutes' where cle like 'echec:%'`);
verifier("I1: après 15 min un essai est de nouveau possible", (await verif(inconnu, "5071")).erreur, "incorrect");
verifier("I1: aucun numéro en clair dans essais",
  (await db.query(`select count(*)::int n from public.essais where cle like '%761230000%' or cle like '%221761230000%'`)).rows[0].n, 0);

// I1 : « suspendu » n'est annoncé qu'avec le bon code.
await db.query(`delete from public.codes_acces where user_id = $1`, [U2]);
await db.query(`select public.definir_code($1, '772223344', '8264')`, [U2]);
await db.query(`update auth.users set banned_until = now() + interval '1 day' where id = $1`, [U2]);
verifier("I1: compte suspendu + mauvais code → incorrect (rien révélé)", (await verif("772223344", "1856")).erreur, "incorrect");
verifier("I1: compte suspendu + bon code → suspendu", (await verif("772223344", "8264")).erreur, "suspendu");
await db.query(`update auth.users set banned_until = null where id = $1`, [U2]);
await db.query(`update public.codes_acces set essais_rates = 0, series_bloquees = 0, dernier_echec_le = null where user_id = $1`, [U2]);

// I2 : la série de blocages retombe à zéro après 24 h sans erreur.
for (let i = 0; i < 5; i++) await verif("772223344", "1856");
verifier("I2: 5 erreurs → bloqué 15 min", (await verif("772223344", "8264")).erreur, "bloque:15");
await db.query(`update public.codes_acces set bloque_jusqu_a = now() - interval '1 minute' where user_id = $1`, [U2]);
for (let i = 0; i < 5; i++) await verif("772223344", "1856");
verifier("I2: 2e série → 30 min", (await verif("772223344", "8264")).erreur, "bloque:30");
await db.query(`update public.codes_acces set bloque_jusqu_a = now() - interval '1 minute', dernier_echec_le = now() - interval '25 hours' where user_id = $1`, [U2]);
for (let i = 0; i < 5; i++) await verif("772223344", "1856");
verifier("I2: 25 h sans erreur → la série repart à 15 min", (await verif("772223344", "8264")).erreur, "bloque:15");
await db.query(`update public.codes_acces set bloque_jusqu_a = null, essais_rates = 0, series_bloquees = 0, dernier_echec_le = null where user_id = $1`, [U2]);

// I5 : code provisoire = 10 minutes après son premier usage ; le vrai code l'annule.
await db.exec(`set role authenticated; select set_config('test.uid', '${ADMIN}', false);`);
const provI5 = (await reinit(U2)).rows[0].code;
await db.exec(`reset role;`);
r = await verif("772223344", provI5);
verifier("I5: provisoire accepté, doit_changer", [r.user_id, r.doit_changer, r.erreur], [U2, true, null]);
verifier("I5: ne vaut plus que ~10 min après le premier usage",
  (await db.query(`select expire_le <= now() + interval '10 minutes' and expire_le > now() + interval '9 minutes' ok from public.codes_acces where user_id = $1`, [U2])).rows[0].ok, true);
verifier("I5: reste utilisable dans la fenêtre (redémarrage de l'app)", (await verif("772223344", provI5)).erreur, null);
await db.query(`select public.definir_code($1, '772223344', '8264')`, [U2]);
verifier("I5: choisir son code supprime l'échéance",
  (await db.query(`select doit_changer, expire_le from public.codes_acces where user_id = $1`, [U2])).rows[0], { doit_changer: false, expire_le: null });

// I6 : le journal admin est écrit par la fonction (même transaction), sans code.
// Le journal est inaltérable : on mesure à partir du nombre de lignes déjà présentes.
const logsAvant = (await db.query(`select count(*)::int n from public.admin_logs`)).rows[0].n;
await db.exec(`set role authenticated; select set_config('test.uid', '${ADMIN}', false);`);
const codeJournal = (await reinit(U2)).rows[0].code;
await db.exec(`reset role;`);
let journal = (await db.query(`select admin_id, action, detail from public.admin_logs order by created_at, id offset $1`, [logsAvant])).rows;
verifier("I6: une ligne de journal pour la réinitialisation", [journal.length, journal[0]?.action, journal[0]?.admin_id], [1, "reinitialisation_code", ADMIN]);
verifier("I6: le code n'apparaît pas dans le journal", JSON.stringify(journal).includes(codeJournal), false);
await db.exec(`set role authenticated; select set_config('test.uid', '${C1}', false);`);
await msg(`select public.admin_reinitialiser_code('${U2}')`);
await db.exec(`reset role;`);
verifier("I6: un refus (non-admin) ne journalise rien",
  (await db.query(`select count(*)::int n from public.admin_logs`)).rows[0].n - logsAvant, 1);
await db.exec(`set role authenticated; select set_config('test.uid', '${ADMIN}', false);`);
await reinit(U2, true);
await db.exec(`reset role;`);
verifier("I6: la libération du numéro est journalisée aussi",
  (await db.query(`select count(*)::int n from public.admin_logs where action = 'liberation_numero' and id in (select id from public.admin_logs order by created_at, id offset ${logsAvant})`)).rows[0].n, 1);

console.log(echecs === 0 ? "\nTOUS LES TESTS PASSENT" : `\n${echecs} TEST(S) EN ÉCHEC`);
process.exit(echecs === 0 ? 0 : 1);
