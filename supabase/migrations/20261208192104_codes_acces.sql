-- Connexion par numéro de téléphone + code à 4 chiffres (app mobile).
-- Le code est haché (bcrypt, pgcrypto) ; la table n'est jamais exposée :
-- seules les fonctions ci-dessous, réservées au rôle service_role (Edge
-- Function), y touchent. pgcrypto est dans le schéma "extensions" chez
-- Supabase (crypt / gen_salt), d'où le search_path des fonctions.

create extension if not exists pgcrypto;

create table if not exists public.codes_acces (
  user_id         uuid primary key references auth.users(id) on delete cascade,
  telephone       text not null unique,          -- normalisé : 221 + 9 chiffres
  code_hash       text not null,
  essais_rates    int not null default 0,
  series_bloquees int not null default 0,        -- nombre de séries de 5 erreurs
  bloque_jusqu_a  timestamptz,
  doit_changer    boolean not null default false, -- code provisoire donné par un admin
  expire_le       timestamptz,                   -- fin de validité du code provisoire (null = jamais)
  cree_le         timestamptz not null default now(),
  modifie_le      timestamptz not null default now()
);

-- Compteur d'essais par clé (« connexion:<ip hachée> », « email-num:<numéro> »…) :
-- limite le nombre de tentatives par fenêtre de temps, de façon atomique.
create table if not exists public.essais (
  cle text not null,
  le  timestamptz not null default now()
);
create index if not exists essais_cle_le on public.essais (cle, le);

alter table public.codes_acces enable row level security;
alter table public.essais enable row level security;
-- Aucune règle RLS et aucun droit : ni anon ni authenticated n'y accèdent.
revoke all on public.codes_acces, public.essais from public, anon, authenticated;
grant all on public.codes_acces, public.essais to service_role;

-- ---------------------------------------------------------------------
-- Numéro normalisé : "221" + 9 chiffres, mobile 70/75/76/77/78 ; sinon null.
create or replace function public.normaliser_telephone(p text)
returns text
language plpgsql
immutable
set search_path = public, extensions
as $$
declare
  v text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
begin
  if v like '00221%' then v := substr(v, 3); end if;
  if length(v) = 9 then v := '221' || v; end if;
  if v ~ '^221(70|75|76|77|78)[0-9]{7}$' then
    return v;
  end if;
  return null;
end;
$$;

-- Codes refusés : suites et répétitions évidentes.
create or replace function public.code_trop_simple(p text)
returns boolean
language sql
immutable
set search_path = public, extensions
as $$
  select p in ('0000','1111','2222','3333','4444','5555','6666','7777','8888','9999',
               '1234','4321','2580','0123','9876');
$$;

-- ---------------------------------------------------------------------
-- Crée ou remplace le code d'un utilisateur et lie son numéro.
-- Erreurs (message) : numero_invalide, code_invalide, code_trop_simple,
-- numero_deja_utilise, numero_different (le compte a déjà un autre numéro lié),
-- suspendu (compte banni ou désactivé).
create or replace function public.definir_code(p_user_id uuid, p_telephone text, p_code text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_tel text := public.normaliser_telephone(p_telephone);
begin
  if v_tel is null then
    raise exception using errcode = 'P0001', message = 'numero_invalide';
  end if;
  if p_code is null or p_code !~ '^[0-9]{4}$' then
    raise exception using errcode = 'P0001', message = 'code_invalide';
  end if;
  if public.code_trop_simple(p_code) then
    raise exception using errcode = 'P0001', message = 'code_trop_simple';
  end if;
  if exists (select 1 from auth.users u where u.id = p_user_id and u.banned_until > now())
     or exists (select 1 from public.commercants m where m.id = p_user_id and not m.actif) then
    raise exception using errcode = 'P0001', message = 'suspendu';
  end if;
  -- Un compte déjà lié garde son numéro : seul l'admin peut le libérer.
  if exists (select 1 from public.codes_acces where user_id = p_user_id and telephone <> v_tel) then
    raise exception using errcode = 'P0001', message = 'numero_different';
  end if;
  if exists (select 1 from public.codes_acces where telephone = v_tel and user_id <> p_user_id) then
    raise exception using errcode = 'P0001', message = 'numero_deja_utilise';
  end if;

  insert into public.codes_acces (user_id, telephone, code_hash)
  values (p_user_id, v_tel, crypt(p_code, gen_salt('bf', 8)))
  on conflict (user_id) do update set
    telephone       = excluded.telephone,
    code_hash       = excluded.code_hash,
    essais_rates    = 0,
    series_bloquees = 0,
    bloque_jusqu_a  = null,
    doit_changer    = false,
    expire_le       = null,
    modifie_le      = now();
end;
$$;

-- ---------------------------------------------------------------------
-- Vérifie numéro + code. Succès : user_id et doit_changer renseignés.
-- Échec : user_id null et erreur = 'incorrect' | 'bloque:<minutes>' | 'suspendu'.
-- (L'échec est renvoyé et non levé : une exception annulerait la
-- transaction, donc l'incrément du compteur d'essais ratés.)
-- Blocage : 5 erreurs → 15 min ; chaque série suivante double l'attente
-- (30, 60 …), plafond 24 h. Un succès remet tout à zéro.
create or replace function public.verifier_code(p_telephone text, p_code text)
returns table (user_id uuid, doit_changer boolean, erreur text)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_tel text := public.normaliser_telephone(p_telephone);
  v_ligne public.codes_acces%rowtype;
  v_series int;
  v_minutes int;
begin
  select * into v_ligne from public.codes_acces c where c.telephone = v_tel for update;
  if not found then
    -- Comparaison factice : même coût qu'un numéro connu (pas de fuite par le temps).
    perform crypt(coalesce(p_code, ''), '$2a$08$aWz7LUNgSzPFL3wAHJNe1.amv.maaQSkLrfjiUABoxC626Rg3CIfG');
    return query select null::uuid, null::boolean, 'incorrect'::text;
    return;
  end if;

  if exists (select 1 from auth.users u where u.id = v_ligne.user_id and u.banned_until > now())
     or exists (select 1 from public.commercants m where m.id = v_ligne.user_id and not m.actif) then
    return query select null::uuid, null::boolean, 'suspendu'::text;
    return;
  end if;

  if v_ligne.bloque_jusqu_a is not null and v_ligne.bloque_jusqu_a > now() then
    v_minutes := ceil(extract(epoch from (v_ligne.bloque_jusqu_a - now())) / 60)::int;
    return query select null::uuid, null::boolean, ('bloque:' || v_minutes)::text;
    return;
  end if;

  if (v_ligne.expire_le is null or v_ligne.expire_le > now())
     and p_code is not null
     and v_ligne.code_hash = crypt(p_code, v_ligne.code_hash) then
    update public.codes_acces c
       set essais_rates = 0, series_bloquees = 0, bloque_jusqu_a = null
     where c.user_id = v_ligne.user_id;
    return query select v_ligne.user_id, v_ligne.doit_changer, null::text;
    return;
  end if;

  -- Échec (mauvais code ou code provisoire expiré).
  if v_ligne.essais_rates + 1 >= 5 then
    v_series := v_ligne.series_bloquees + 1;
    update public.codes_acces c
       set essais_rates = 0,
           series_bloquees = v_series,
           bloque_jusqu_a = now() + make_interval(mins => least(15 * (2 ^ least(v_series - 1, 7))::int, 1440))
     where c.user_id = v_ligne.user_id;
  else
    update public.codes_acces c set essais_rates = c.essais_rates + 1 where c.user_id = v_ligne.user_id;
  end if;
  return query select null::uuid, null::boolean, 'incorrect'::text;
end;
$$;

-- ---------------------------------------------------------------------
-- Réserve un essai pour cette clé : renvoie false si la limite est déjà
-- atteinte dans la fenêtre (rien n'est alors enregistré). Un verrou par clé
-- rend « compter puis insérer » atomique : des appels parallèles ne
-- dépassent pas la limite. Purge les lignes de plus d'un jour.
create or replace function public.reserver_essai(p_cle text, p_limite int, p_fenetre interval)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform pg_advisory_xact_lock(hashtext(p_cle));
  delete from public.essais where le < now() - interval '1 day';
  if (select count(*) from public.essais where cle = p_cle and le > now() - p_fenetre) >= p_limite then
    return false;
  end if;
  insert into public.essais (cle, le) values (p_cle, now());
  return true;
end;
$$;

-- Rend l'essai le plus récent de cette clé (ex. : connexion réussie).
create or replace function public.liberer_essai(p_cle text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform pg_advisory_xact_lock(hashtext(p_cle));
  delete from public.essais
   where ctid = (select ctid from public.essais where cle = p_cle order by le desc limit 1);
end;
$$;

revoke all on function public.reserver_essai(text, int, interval) from public, anon, authenticated;
revoke all on function public.liberer_essai(text) from public, anon, authenticated;
grant execute on function public.reserver_essai(text, int, interval) to service_role;
grant execute on function public.liberer_essai(text) to service_role;

revoke all on function public.normaliser_telephone(text) from public, anon, authenticated;
revoke all on function public.code_trop_simple(text) from public, anon, authenticated;
revoke all on function public.definir_code(uuid, text, text) from public, anon, authenticated;
revoke all on function public.verifier_code(text, text) from public, anon, authenticated;
grant execute on function public.normaliser_telephone(text) to service_role;
grant execute on function public.code_trop_simple(text) to service_role;
grant execute on function public.definir_code(uuid, text, text) to service_role;
grant execute on function public.verifier_code(text, text) to service_role;
