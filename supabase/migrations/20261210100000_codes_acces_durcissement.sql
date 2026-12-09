-- Durcissement de la connexion par code (relecture sécurité de décembre 2026).
-- Tout est « create or replace » ou « if not exists » : rejouable sans risque,
-- quel que soit le contenu exact des deux migrations précédentes déjà
-- appliquées en production (codes_acces, admin_reinitialiser_code).
--
-- B1  : un compte à l'adresse technique « <numéro>@telephone.sama-cahier.com »
--       ne peut être créé que par la fonction serveur « acces » (marque
--       app_metadata.origine = 'acces', que l'inscription publique ne peut
--       pas poser). Sans cela, n'importe qui pouvait réserver le numéro
--       d'une commerçante avant elle.
-- I1  : un numéro inconnu est bloqué comme un numéro connu ; « suspendu »
--       n'est annoncé qu'avec le bon code.
-- I2  : la série de blocages retombe à zéro après 24 h sans erreur.
-- I3  : liste de codes refusés élargie (années, répétitions, suites…).
-- I5  : un code provisoire n'est plus valable que 10 minutes après son
--       premier usage (le temps de choisir son vrai code).
-- I6  : le journal admin est écrit par la fonction SQL elle-même.

-- ---------------------------------------------------------------------
-- B1. Adresse technique réservée à la fonction « acces ».
-- Contrôle DIFFÉRÉ (fin de transaction) : GoTrue insère d'abord le compte puis
-- pose app_metadata dans la même transaction ; un contrôle immédiat verrait
-- donc toujours la marque absente. On relit la ligne finale.
create or replace function public.refuser_email_technique()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_origine text;
begin
  if tg_op = 'UPDATE' and new.email is not distinct from old.email then
    return null;
  end if;
  select lower(coalesce(u.email, '')), coalesce(u.raw_app_meta_data ->> 'origine', '')
    into v_email, v_origine
    from auth.users u where u.id = new.id;
  if not found then
    return null; -- compte supprimé entre-temps (ex. nettoyage d'une inscription échouée)
  end if;
  if v_email like '%@telephone.sama-cahier.com' and v_origine <> 'acces' then
    raise exception 'email_reserve' using errcode = 'P0001';
  end if;
  return null;
end;
$$;

drop trigger if exists refuser_email_technique on auth.users;
create constraint trigger refuser_email_technique
  after insert or update of email on auth.users
  deferrable initially deferred
  for each row execute function public.refuser_email_technique();

-- ---------------------------------------------------------------------
-- I2. Date du dernier échec, pour remettre les séries à zéro.
alter table public.codes_acces add column if not exists dernier_echec_le timestamptz;

-- ---------------------------------------------------------------------
-- I3. Codes refusés : répétitions (1111, 1212, 1122), suites (1234, 4321,
-- 2468…), années 1930-2039, et les codes les plus courants.
create or replace function public.code_trop_simple(p text)
returns boolean
language sql
immutable
set search_path = public, extensions
as $$
  select p ~ '^(\d)\1{3}$'
      or p ~ '^(\d\d)\1$'
      or p ~ '^(\d)\1(\d)\2$'
      or p ~ '^(19[3-9][0-9]|20[0-3][0-9])$'
      or p in ('0123','1234','2345','3456','4567','5678','6789',
               '9876','8765','7654','6543','5432','4321','3210',
               '0246','2468','1357','3579','9753','8642','7531',
               '2580','0852','1004','0007','1230','1011','1112','0101','1010',
               '6969','5683','1313','2001','1999');
$$;

-- ---------------------------------------------------------------------
-- I1, I2, I5. Vérification numéro + code.
-- Numéro inconnu : les échecs sont comptés dans « essais » (clé hachée) avec
-- la même règle que pour un numéro connu, donc la réponse « bloque » ne
-- révèle pas si le numéro est inscrit.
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
  v_cle text;
  v_n int;
  v_dernier timestamptz;
  v_fin timestamptz;
begin
  select * into v_ligne from public.codes_acces c where c.telephone = v_tel for update;

  if not found then
    -- Comparaison factice : même coût qu'un numéro connu (pas de fuite par le temps).
    perform crypt(coalesce(p_code, ''), '$2a$08$aWz7LUNgSzPFL3wAHJNe1.amv.maaQSkLrfjiUABoxC626Rg3CIfG');
    v_cle := 'echec:' || encode(digest(coalesce(v_tel, 'invalide'), 'sha256'), 'hex');
    perform pg_advisory_xact_lock(hashtext(v_cle));
    select count(*)::int, max(e.le) into v_n, v_dernier
      from public.essais e where e.cle = v_cle and e.le > now() - interval '1 day';
    if v_n > 0 and v_n % 5 = 0 then
      v_fin := v_dernier + make_interval(mins => least(15 * (2 ^ least(v_n / 5 - 1, 7))::int, 1440));
      if v_fin > now() then
        v_minutes := ceil(extract(epoch from (v_fin - now())) / 60)::int;
        return query select null::uuid, null::boolean, ('bloque:' || v_minutes)::text;
        return;
      end if;
    end if;
    insert into public.essais (cle, le) values (v_cle, now());
    return query select null::uuid, null::boolean, 'incorrect'::text;
    return;
  end if;

  -- I2 : 24 h sans erreur = on repart de zéro.
  if v_ligne.dernier_echec_le is not null and v_ligne.dernier_echec_le < now() - interval '1 day' then
    v_ligne.essais_rates := 0;
    v_ligne.series_bloquees := 0;
  end if;

  if v_ligne.bloque_jusqu_a is not null and v_ligne.bloque_jusqu_a > now() then
    v_minutes := ceil(extract(epoch from (v_ligne.bloque_jusqu_a - now())) / 60)::int;
    return query select null::uuid, null::boolean, ('bloque:' || v_minutes)::text;
    return;
  end if;

  if (v_ligne.expire_le is null or v_ligne.expire_le > now())
     and p_code is not null
     and v_ligne.code_hash = crypt(p_code, v_ligne.code_hash) then
    -- I1 : « suspendu » seulement avec le bon code.
    if exists (select 1 from auth.users u where u.id = v_ligne.user_id and u.banned_until > now())
       or exists (select 1 from public.commercants m where m.id = v_ligne.user_id and not m.actif) then
      return query select null::uuid, null::boolean, 'suspendu'::text;
      return;
    end if;
    update public.codes_acces c
       set essais_rates = 0, series_bloquees = 0, bloque_jusqu_a = null, dernier_echec_le = null,
           -- I5 : code provisoire = 10 minutes après son premier usage.
           expire_le = case
             when c.doit_changer and c.expire_le > now() + interval '10 minutes'
               then now() + interval '10 minutes'
             else c.expire_le
           end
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
           dernier_echec_le = now(),
           bloque_jusqu_a = now() + make_interval(mins => least(15 * (2 ^ least(v_series - 1, 7))::int, 1440))
     where c.user_id = v_ligne.user_id;
  else
    update public.codes_acces c
       set essais_rates = v_ligne.essais_rates + 1,
           series_bloquees = v_ligne.series_bloquees,
           dernier_echec_le = now()
     where c.user_id = v_ligne.user_id;
  end if;
  return query select null::uuid, null::boolean, 'incorrect'::text;
end;
$$;

-- ---------------------------------------------------------------------
-- I6. Réinitialisation par un admin : le journal est écrit ici, dans la même
-- transaction, avec l'identité de l'appelant (aucun code en clair).
create or replace function public.admin_reinitialiser_code(p_user_id uuid, p_liberer_numero boolean default false)
returns table (code text, telephone text)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code text;
  v_tel text;
  v_octets bytea;
  v_commerce text;
  v_commercant uuid;
begin
  if not public.is_admin() then
    raise exception using errcode = 'P0001', message = 'interdit';
  end if;

  select c.telephone into v_tel from public.codes_acces c where c.user_id = p_user_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'aucun_code';
  end if;

  select m.id, m.nom_commerce into v_commercant, v_commerce
    from public.commercants m where m.id = p_user_id;

  if p_liberer_numero then
    delete from public.codes_acces where user_id = p_user_id;
    insert into public.admin_logs (admin_id, action, commercant_id, detail)
    values (auth.uid(), 'liberation_numero', v_commercant,
            'Numéro de l''app libéré — ' || coalesce(v_commerce, p_user_id::text));
    return query select null::text, v_tel;
    return;
  end if;

  loop
    v_octets := gen_random_bytes(4);
    -- 32 bits mod 10000 : biais négligeable (< 0,0003 %) pour un code à usage unique.
    v_code := lpad(((get_byte(v_octets, 0)::bigint * 16777216
                   + get_byte(v_octets, 1) * 65536
                   + get_byte(v_octets, 2) * 256
                   + get_byte(v_octets, 3)) % 10000)::text, 4, '0');
    exit when not public.code_trop_simple(v_code);
  end loop;

  update public.codes_acces c
     set code_hash        = crypt(v_code, gen_salt('bf', 8)),
         doit_changer     = true,
         expire_le        = now() + interval '24 hours',
         essais_rates     = 0,
         series_bloquees  = 0,
         bloque_jusqu_a   = null,
         dernier_echec_le = null,
         modifie_le       = now()
   where c.user_id = p_user_id;

  insert into public.admin_logs (admin_id, action, commercant_id, detail)
  values (auth.uid(), 'reinitialisation_code', v_commercant,
          'Code de l''app réinitialisé — ' || coalesce(v_commerce, p_user_id::text));

  return query select v_code, v_tel;
end;
$$;

revoke all on function public.admin_reinitialiser_code(uuid, boolean) from public, anon;
grant execute on function public.admin_reinitialiser_code(uuid, boolean) to authenticated;
revoke all on function public.verifier_code(text, text) from public, anon, authenticated;
grant execute on function public.verifier_code(text, text) to service_role;
revoke all on function public.code_trop_simple(text) from public, anon, authenticated;
grant execute on function public.code_trop_simple(text) to service_role;
