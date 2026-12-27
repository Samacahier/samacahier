-- Correctifs de la revue finale de l'administration de la plateforme.
--
--   C1  mouvements_stock (table de production, absente de ce dépôt) était
--       lisible par toute l'équipe via is_admin() : convertie comme les autres
--       tables commerciales (lecture = propriétaire ou acces_valide), et la
--       migration échoue s'il reste une policy fondée sur is_admin().
--   C2  Les comptes de l'équipe ne se gèrent pas depuis l'écran boutiques :
--       ni réinitialisation / libération du code, ni fiche, ni accès motivé.
--   I1  journaliser_admin ne perd plus un refus visant une boutique inconnue.
--   I2  Changement de rôle et mode maintenance journalisés par la base ;
--       plus d'écriture directe dans parametres_plateforme.
--   I4  Motif obligatoire en SQL pour la réinitialisation du code.
--   M1  Une seule règle de motif (5 caractères hors espaces, 500 au plus).
--   M2  journaliser_admin : résultat contrôlé, détail et motif bornés.
-- Signatures, colonnes de retour et droits des fonctions existantes inchangés.

-- ---------------------------------------------------------------------
-- M1 : motif de 5 caractères hors espaces au moins, 500 caractères au plus
-- (même règle que motifValide() côté site).
create or replace function public.motif_valide(p_motif text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select length(regexp_replace(coalesce(p_motif, ''), '\s', '', 'g')) >= 5
     and char_length(coalesce(p_motif, '')) <= 500;
$$;

-- ---------------------------------------------------------------------
-- I1 b, M2 : commercant_id n'est posé que si la boutique existe (sinon la
-- clé étrangère faisait échouer, donc perdre, le refus) ; résultat contrôlé ;
-- détail et motif bornés à 500 caractères.
create or replace function public.journaliser_admin(
  p_action text,
  p_cible_type text,
  p_cible_id uuid,
  p_resultat text,
  p_detail text default null,
  p_motif text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.role_equipe();
  v_id uuid;
begin
  if v_role is null then
    raise exception 'Réservé à l''équipe admin' using errcode = '42501';
  end if;
  if p_resultat is null or p_resultat not in ('succes', 'refus', 'erreur') then
    raise exception 'Résultat invalide' using errcode = '22023';
  end if;

  insert into public.admin_logs (
    admin_id, action, commercant_id, detail,
    role_au_moment, cible_type, cible_id, resultat, session_ref, motif
  ) values (
    auth.uid(), p_action,
    case when p_cible_type = 'boutique'
              and exists (select 1 from public.commercants c where c.id = p_cible_id)
         then p_cible_id end,
    left(p_detail, 500), v_role, p_cible_type, p_cible_id, p_resultat,
    nullif(current_setting('request.jwt.claims', true), '')::json ->> 'session_id',
    left(p_motif, 500)
  ) returning id into v_id;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- I2 : le changement de rôle est journalisé dans la même transaction. La
-- ligne est écrite avant la modification : un super admin qui se désactive
-- n'aurait plus de rôle pour journaliser après coup ; si la modification est
-- refusée ensuite, la ligne est annulée avec elle. Détail : rôle et actif
-- seulement (jamais d'e-mail).
create or replace function public.definir_role_equipe(p_user uuid, p_role text, p_actif boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.a_permission('equipe.gerer') then
    raise exception 'Action réservée aux super admins' using errcode = '42501';
  end if;
  if p_role not in ('super_admin', 'support', 'analyste') then
    raise exception 'Rôle invalide' using errcode = '22023';
  end if;

  -- Verrou : deux rétrogradations simultanées ne doivent pas vider les super admins.
  perform 1 from public.equipe_admin where role = 'super_admin' and actif for update;

  perform public.journaliser_admin(
    'definir_role_equipe', 'equipe', p_user, 'succes',
    'role=' || p_role || ' actif=' || coalesce(p_actif, true)::text
  );

  insert into public.equipe_admin (user_id, role, actif)
    values (p_user, p_role, coalesce(p_actif, true))
    on conflict (user_id) do update
      set role = excluded.role, actif = excluded.actif, updated_at = now();

  if not exists (select 1 from public.equipe_admin where role = 'super_admin' and actif) then
    raise exception 'Il doit rester au moins un super admin actif' using errcode = 'P0001';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- I2 : mode maintenance par fonction journalisée (equipe.gerer) ; l'écriture
-- directe dans parametres_plateforme est retirée à tous les clients.
create or replace function public.admin_definir_maintenance(p_actif boolean, p_message text default null)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_message text := nullif(btrim(coalesce(p_message, '')), '');
begin
  if not public.a_permission('equipe.gerer') then
    raise exception 'Action réservée aux super admins' using errcode = '42501';
  end if;
  if p_actif is null then
    raise exception 'Statut manquant' using errcode = '22023';
  end if;

  update public.parametres_plateforme
     set maintenance_active = p_actif,
         maintenance_message = v_message,
         updated_at = now(),
         updated_by = auth.uid()
   where id = 1;

  perform public.journaliser_admin(
    case when p_actif then 'maintenance_activee' else 'maintenance_desactivee' end,
    'plateforme', null, 'succes',
    case when p_actif
         then 'Mode maintenance activé' || coalesce(' — « ' || v_message || ' »', '')
         else 'Mode maintenance désactivé' end
  );
  return p_actif;
end;
$$;

drop policy if exists "parametres_plateforme_update" on public.parametres_plateforme;
revoke insert, update, delete on public.parametres_plateforme from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- C2, I4 : motif obligatoire en SQL ; jamais sur son propre compte ni sur un
-- compte de l'équipe (actif ou non) : un support pourrait sinon prendre la
-- main sur un super admin. Corps identique à 20261226140000 sinon.
create or replace function public.admin_reinitialiser_code(
  p_user_id uuid,
  p_liberer_numero boolean default false,
  p_motif text default null
)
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
  v_motif text := btrim(coalesce(p_motif, ''));
begin
  if not public.a_permission('comptes.reinitialiser') then
    raise exception using errcode = '42501', message = 'interdit';
  end if;
  if not public.motif_valide(p_motif) then
    raise exception using errcode = '22023', message = 'motif_requis';
  end if;
  if p_user_id = auth.uid() or exists (select 1 from public.equipe_admin e where e.user_id = p_user_id) then
    raise exception using errcode = '42501', message = 'compte_equipe';
  end if;

  select c.telephone into v_tel from public.codes_acces c where c.user_id = p_user_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'aucun_code';
  end if;

  select m.id, m.nom_commerce into v_commercant, v_commerce
    from public.commercants m where m.id = p_user_id;

  if p_liberer_numero then
    delete from public.codes_acces where user_id = p_user_id;
    perform public.journaliser_admin(
      'liberation_numero',
      case when v_commercant is null then 'compte' else 'boutique' end, p_user_id, 'succes',
      'Numéro de l''app libéré — ' || coalesce(v_commerce, p_user_id::text),
      v_motif
    );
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

  perform public.journaliser_admin(
    'reinitialisation_code',
    case when v_commercant is null then 'compte' else 'boutique' end, p_user_id, 'succes',
    'Code de l''app réinitialisé — ' || coalesce(v_commerce, p_user_id::text),
    v_motif
  );

  return query select v_code, v_tel;
end;
$$;

-- ---------------------------------------------------------------------
-- C2 : la fiche d'un compte de l'équipe n'est pas une fiche boutique
-- (0 ligne, comme une boutique inconnue). Corps identique à 20261226140000 sinon.
create or replace function public.admin_fiche_boutique(p_id uuid)
returns table (
  id uuid,
  nom_commerce text,
  activite text,
  adresse text,
  ville_region text,
  telephone text,
  telephone_pro text,
  email_pro text,
  logo_url text,
  ninea text,
  rccm text,
  devise text,
  actif boolean,
  cree_le timestamptz,
  derniere_activite timestamptz,
  derniere_vente timestamptz,
  nb_ventes bigint,
  nb_produits bigint,
  nb_clients bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if not public.a_permission('boutiques.voir') then
    raise exception 'Accès réservé à l''équipe' using errcode = '42501';
  end if;

  return query
  select
    c.id, c.nom_commerce::text, c.activite::text, c.adresse::text, c.ville_region::text,
    c.telephone::text, c.telephone_pro::text, c.email_pro::text, c.logo_url::text,
    c.ninea::text, c.rccm::text, c.devise::text, c.actif, c.created_at,
    greatest(
      (select max(x.created_at) from public.ventes x where x.commercant_id = c.id),
      (select max(x.created_at) from public.depenses x where x.commercant_id = c.id),
      (select max(x.created_at) from public.caisse x where x.commercant_id = c.id)
    ),
    (select max(x.created_at) from public.ventes x where x.commercant_id = c.id),
    (select count(*) from public.ventes x where x.commercant_id = c.id),
    (select count(*) from public.stocks x where x.commercant_id = c.id),
    (select count(*) from public.clients x where x.commercant_id = c.id)
  from public.commercants c
  where c.id = p_id
    and not exists (select 1 from public.equipe_admin e where e.user_id = c.id);
end;
$$;

-- ---------------------------------------------------------------------
-- C2, M1 : motif_valide (même règle que le site) ; un compte de l'équipe
-- est traité comme une boutique introuvable. Corps identique à 20261226120000 sinon.
create or replace function public.ouvrir_acces_boutique(p_commercant uuid, p_motif text)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_motif text := btrim(coalesce(p_motif, ''));
  v_expire timestamptz;
begin
  if not public.a_permission('donnees_privees.ouvrir') then
    raise exception 'Accès aux données privées non autorisé' using errcode = '42501';
  end if;
  if not public.motif_valide(p_motif) then
    raise exception 'Motif obligatoire (au moins 5 caractères, 500 au plus)' using errcode = '22023';
  end if;
  if not exists (select 1 from public.commercants where id = p_commercant)
     or exists (select 1 from public.equipe_admin e where e.user_id = p_commercant) then
    raise exception 'Boutique introuvable' using errcode = 'P0002';
  end if;

  -- Une seule boutique à la fois : l'autorisation en cours est close. Verrou
  -- par membre jusqu'à la fin de la transaction : sans lui, deux appels
  -- simultanés fermeraient chacun l'ancienne puis inséreraient tous deux.
  perform pg_advisory_xact_lock(hashtextextended('acces_donnees_boutique:' || auth.uid()::text, 0));
  update public.acces_donnees_boutique
    set expire_le = now()
    where admin_id = auth.uid() and expire_le > now();

  insert into public.acces_donnees_boutique (admin_id, commercant_id, motif, expire_le)
    values (auth.uid(), p_commercant, v_motif, now() + interval '30 minutes')
    returning expire_le into v_expire;

  perform public.journaliser_admin('ouvrir_acces_boutique', 'boutique', p_commercant, 'succes', null, v_motif);

  return v_expire;
end;
$$;

-- ---------------------------------------------------------------------
-- C1 : convertit une table commerciale dont des policies s'appuient encore
-- sur is_admin(). Les noms, commandes, rôles et autres conditions de chaque
-- policy sont gardés ; seule la branche is_admin() change :
--   - policy de lecture (SELECT) : remplacée par acces_valide(commercant_id) ;
--   - toute autre policy (écriture, ou ALL) : remplacée par false, donc
--     propriétaire seul (une policy ALL perd aussi la lecture d'équipe :
--     refus par défaut).
-- Outil de migration, pas de security definer, exécutable par personne
-- d'autre que le propriétaire.
create or replace function public.proteger_table_commerciale(p_table regclass)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_schema text;
  v_table text;
  p record;
  v_qual text;
  v_check text;
  v_remplacement text;
begin
  select n.nspname, c.relname into v_schema, v_table
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.oid = p_table;

  if not exists (
    select 1 from pg_attribute a
    where a.attrelid = p_table and a.attname = 'commercant_id' and not a.attisdropped
  ) then
    raise exception 'La table % n''a pas de colonne commercant_id', p_table using errcode = '42703';
  end if;

  for p in
    select * from pg_policies
    where schemaname = v_schema and tablename = v_table
      and (qual ~ 'is_admin' or with_check ~ 'is_admin')
  loop
    v_remplacement := case when p.cmd = 'SELECT' then 'public.acces_valide(commercant_id)' else 'false' end;
    v_qual := regexp_replace(p.qual, '(public\.)?is_admin\(\)', v_remplacement, 'g');
    v_check := regexp_replace(p.with_check, '(public\.)?is_admin\(\)', v_remplacement, 'g');

    execute format('drop policy %I on %I.%I', p.policyname, v_schema, v_table);
    execute format(
      'create policy %I on %I.%I as %s for %s to %s%s%s',
      p.policyname, v_schema, v_table, p.permissive, p.cmd,
      (select string_agg(case when r = 'public' then 'public' else quote_ident(r) end, ', ') from unnest(p.roles) r),
      case when v_qual is not null then ' using (' || v_qual || ')' else '' end,
      case when v_check is not null then ' with check (' || v_check || ')' else '' end
    );
  end loop;
end;
$$;

-- mouvements_stock n'existe qu'en production (migration 20261223100000 du
-- dépôt principal) : convertie si elle est là.
do $$
begin
  if to_regclass('public.mouvements_stock') is not null then
    perform public.proteger_table_commerciale('public.mouvements_stock');
  end if;
end;
$$;

-- ---------------------------------------------------------------------
revoke execute on function public.motif_valide(text) from public, anon;
revoke execute on function public.journaliser_admin(text, text, uuid, text, text, text) from public, anon;
revoke execute on function public.definir_role_equipe(uuid, text, boolean) from public, anon;
revoke execute on function public.admin_definir_maintenance(boolean, text) from public, anon;
revoke execute on function public.admin_reinitialiser_code(uuid, boolean, text) from public, anon;
revoke execute on function public.admin_fiche_boutique(uuid) from public, anon;
revoke execute on function public.ouvrir_acces_boutique(uuid, text) from public, anon;
revoke execute on function public.proteger_table_commerciale(regclass) from public, anon, authenticated;
grant execute on function public.motif_valide(text) to authenticated;
grant execute on function public.journaliser_admin(text, text, uuid, text, text, text) to authenticated;
grant execute on function public.definir_role_equipe(uuid, text, boolean) to authenticated;
grant execute on function public.admin_definir_maintenance(boolean, text) to authenticated;
grant execute on function public.admin_reinitialiser_code(uuid, boolean, text) to authenticated;
grant execute on function public.admin_fiche_boutique(uuid) to authenticated;
grant execute on function public.ouvrir_acces_boutique(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- Garde-fou : is_admin() vaut pour tout membre actif, Analyste compris.
-- Aucune policy ne doit plus s'y fier (une table de production oubliée par
-- ce dépôt ferait échouer la migration au lieu de rester ouverte). Aucune
-- exception autorisée à ce jour.
do $$
declare
  v_liste text;
begin
  select string_agg(format('%I.%I (%I)', schemaname, tablename, policyname), ', ')
    into v_liste
    from pg_policies
    where schemaname = 'public'
      and (qual ~ 'is_admin' or with_check ~ 'is_admin');
  if v_liste is not null then
    raise exception 'Policies encore fondées sur is_admin() : %', v_liste;
  end if;
end;
$$;
