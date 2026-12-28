-- Agrégats admin sans données privées, et fin des gardes `is_admin()`.
--
-- Depuis 20261226120000, l'équipe ne lit plus les ventes/caisse/dépenses des
-- boutiques sans autorisation motivée. Les agrégats `security invoker` ne
-- voyaient donc plus rien : ils passent en `security definer` et vérifient
-- eux-mêmes une permission précise (is_admin() est vrai pour tout membre,
-- Analyste compris) :
--   - chiffres de la plateforme entière (aucun détail par boutique) :
--     tableau_bord.voir ;
--   - identité et activité par boutique : boutiques.voir ;
--   - montant par boutique : seulement si acces_valide(boutique) ;
--   - code de l'app (réinitialisation, libération du numéro) :
--     comptes.reinitialiser ;
--   - mode maintenance : equipe.gerer.
-- Signatures et colonnes de retour inchangées pour les fonctions existantes.

-- ---------------------------------------------------------------------
-- KPIs de la Vue d'ensemble (corps identique à 20261108120000).
create or replace function public.admin_kpis()
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  resultat json;
begin
  if not public.a_permission('tableau_bord.voir') then
    raise exception 'Accès réservé à l''équipe' using errcode = '42501';
  end if;

  with
  derniere_activite as (
    select commercant_id, max(created_at) as derniere
    from (
      select commercant_id, max(created_at) as created_at from public.ventes group by commercant_id
      union all
      select commercant_id, max(created_at) from public.depenses group by commercant_id
      union all
      select commercant_id, max(created_at) from public.caisse group by commercant_id
    ) t
    group by commercant_id
  ),
  jours as (
    select generate_series(
      (now() at time zone 'utc')::date - 29,
      (now() at time zone 'utc')::date,
      interval '1 day'
    )::date as jour
  )
  select json_build_object(
    'total_commercants', (select count(*) from public.commercants),
    'commercants_actifs', (select count(*) from public.commercants where actif),
    'ca_cumule_mois', (
      select coalesce(sum(montant_total), 0)
      from public.ventes
      where date_vente >= date_trunc('month', current_date)::date
        and date_vente < (date_trunc('month', current_date) + interval '1 month')::date
    ),
    'nouveaux_inscrits_7j', (
      select count(*) from public.commercants where created_at >= now() - interval '7 days'
    ),
    'inactifs_14j', (
      select count(*)
      from public.commercants c
      left join derniere_activite d on d.commercant_id = c.id
      where coalesce(d.derniere, c.created_at) < now() - interval '14 days'
    ),
    'inscriptions_par_jour', (
      select json_agg(json_build_object('date', j.jour, 'count', coalesce(n.nb, 0)) order by j.jour)
      from jours j
      left join (
        select (created_at at time zone 'utc')::date as jour, count(*) as nb
        from public.commercants
        where created_at >= now() - interval '31 days'
        group by 1
      ) n on n.jour = j.jour
    )
  )
  into resultat;

  return resultat;
end;
$$;

-- ---------------------------------------------------------------------
-- CA de la plateforme par mois (corps identique à 20261108140000).
create or replace function public.admin_ca_par_mois(p_nombre_mois int default 6)
returns table (mois text, ca numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.a_permission('tableau_bord.voir') then
    raise exception 'Accès réservé à l''équipe' using errcode = '42501';
  end if;

  return query
  with mois as (
    select generate_series(
      date_trunc('month', current_date) - make_interval(months => p_nombre_mois - 1),
      date_trunc('month', current_date),
      interval '1 month'
    )::date as debut
  )
  select to_char(m.debut, 'YYYY-MM'), coalesce(sum(v.montant_total), 0)
  from mois m
  left join public.ventes v
    on v.date_vente >= m.debut
   and v.date_vente < (m.debut + interval '1 month')::date
  group by m.debut
  order by m.debut;
end;
$$;

-- ---------------------------------------------------------------------
-- CA et nombre de ventes par boutique. Le nombre de ventes est un compteur
-- (visible avec boutiques.voir) ; le montant est une donnée commerciale :
-- null sauf si le membre a une autorisation motivée en cours sur la boutique.
create or replace function public.admin_ca_par_commercant(
  p_debut date,
  p_fin date,
  p_commercant_ids uuid[] default null
)
returns table (commercant_id uuid, ca numeric, nombre_ventes bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.a_permission('boutiques.voir') then
    raise exception 'Accès réservé à l''équipe' using errcode = '42501';
  end if;

  return query
  select
    v.commercant_id,
    case when public.acces_valide(v.commercant_id) then sum(v.montant_total) end,
    count(*)
  from public.ventes v
  where v.date_vente >= p_debut
    and v.date_vente < p_fin
    and (p_commercant_ids is null or v.commercant_id = any (p_commercant_ids))
  group by v.commercant_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Suivi d'activité par boutique (e-mail, téléphone) : boutiques.voir.
-- Corps identique à 20261203173636, seule la garde change.
create or replace function public.admin_activite_commercants(
  p_filtre text default 'tous',
  p_recherche text default null,
  p_limite integer default 25,
  p_decalage integer default 0
)
returns table (
  id uuid,
  nom_commerce text,
  email text,
  telephone text,
  inscrit_le timestamptz,
  derniere_connexion timestamptz,
  derniere_vente timestamptz,
  derniere_activite timestamptz,
  nombre_ventes bigint,
  statut text,
  compte_actif boolean,
  total bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  terme text := nullif(trim(coalesce(p_recherche, '')), '');
begin
  if not public.a_permission('boutiques.voir') then
    raise exception 'Accès réservé à l''équipe' using errcode = '42501';
  end if;
  if p_filtre not in ('tous', 'actifs', 'inactifs', 'jamais_vendu') then
    raise exception 'Filtre inconnu : %', p_filtre using errcode = '22023';
  end if;
  -- % et _ tapés par l'admin sont cherchés tels quels.
  if terme is not null then
    terme := '%' || replace(replace(replace(terme, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  return query
  with base as (
    select
      c.id,
      c.nom_commerce,
      coalesce(u.email, c.email_pro)::text as email,
      coalesce(nullif(c.telephone, ''), c.telephone_pro)::text as telephone,
      c.created_at as inscrit_le,
      u.last_sign_in_at as derniere_connexion,
      v.derniere as derniere_vente,
      coalesce(v.nombre, 0) as nombre_ventes,
      greatest(v.derniere, d.derniere, m.derniere) as derniere_activite,
      c.actif as compte_actif
    from public.commercants c
    left join auth.users u on u.id = c.id
    left join lateral (
      select max(x.created_at) as derniere, count(*) as nombre
      from public.ventes x where x.commercant_id = c.id
    ) v on true
    left join lateral (
      select max(x.created_at) as derniere from public.depenses x where x.commercant_id = c.id
    ) d on true
    left join lateral (
      select max(x.created_at) as derniere from public.caisse x where x.commercant_id = c.id
    ) m on true
  ),
  classe as (
    select
      b.*,
      case
        when coalesce(b.derniere_activite, b.inscrit_le) < now() - interval '14 days' then 'inactif'
        else 'actif'
      end as statut
    from base b
  )
  select
    k.id, k.nom_commerce, k.email, k.telephone, k.inscrit_le, k.derniere_connexion,
    k.derniere_vente, k.derniere_activite, k.nombre_ventes, k.statut, k.compte_actif,
    count(*) over () as total
  from classe k
  where (
      p_filtre = 'tous'
      or (p_filtre = 'actifs' and k.statut = 'actif')
      or (p_filtre = 'inactifs' and k.statut = 'inactif')
      or (p_filtre = 'jamais_vendu' and k.nombre_ventes = 0)
    )
    and (
      terme is null
      or k.nom_commerce ilike terme
      or k.email ilike terme
      or k.telephone ilike terme
    )
  order by
    case when p_filtre in ('inactifs', 'jamais_vendu')
      then coalesce(k.derniere_activite, k.inscrit_le) end asc nulls last,
    coalesce(k.derniere_activite, k.inscrit_le) desc nulls last,
    k.id
  limit least(greatest(coalesce(p_limite, 25), 1), 10000)
  offset greatest(coalesce(p_decalage, 0), 0);
end;
$$;

-- ---------------------------------------------------------------------
-- Compteurs des onglets : de simples nombres sur toute la plateforme, donc
-- tableau_bord.voir. Calculés ici plutôt que via admin_activite_commercants,
-- qui exige boutiques.voir (l'analyste n'y a pas droit). Même règle
-- d'inactivité (14 jours) que admin_kpis.
create or replace function public.admin_activite_compteurs()
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  resultat json;
begin
  if not public.a_permission('tableau_bord.voir') then
    raise exception 'Accès réservé à l''équipe' using errcode = '42501';
  end if;

  with base as (
    select
      c.created_at as inscrit_le,
      (select count(*) from public.ventes x where x.commercant_id = c.id) as nombre_ventes,
      greatest(
        (select max(x.created_at) from public.ventes x where x.commercant_id = c.id),
        (select max(x.created_at) from public.depenses x where x.commercant_id = c.id),
        (select max(x.created_at) from public.caisse x where x.commercant_id = c.id)
      ) as derniere_activite
    from public.commercants c
  ),
  classe as (
    select
      b.nombre_ventes,
      case
        when coalesce(b.derniere_activite, b.inscrit_le) < now() - interval '14 days' then 'inactif'
        else 'actif'
      end as statut
    from base b
  )
  select json_build_object(
    'total', count(*),
    'actifs', count(*) filter (where statut = 'actif'),
    'inactifs', count(*) filter (where statut = 'inactif'),
    'jamais_vendu', count(*) filter (where nombre_ventes = 0)
  )
  into resultat
  from classe;

  return resultat;
end;
$$;

-- ---------------------------------------------------------------------
-- Liste paginée des boutiques (remplace la vue admin_commercants_overview,
-- qui renvoyait les soldes de caisse et le CA de chaque boutique à tout
-- lecteur de commercants). Identité, statut et dernière activité seulement :
-- aucune colonne d'argent. Filtre ou tri inconnu : valeur par défaut, comme
-- la page le faisait avec la vue.
create or replace function public.admin_commercants_liste(
  p_recherche text default null,
  p_filtre text default 'tous',
  p_tri text default 'recent',
  p_limite integer default 25,
  p_decalage integer default 0
)
returns table (
  id uuid,
  nom_commerce text,
  adresse text,
  telephone text,
  created_at timestamptz,
  logo_url text,
  activite text,
  ninea text,
  rccm text,
  telephone_pro text,
  email_pro text,
  ville_region text,
  devise text,
  actif boolean,
  derniere_activite timestamptz,
  total bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  terme text := nullif(trim(coalesce(p_recherche, '')), '');
begin
  if not public.a_permission('boutiques.voir') then
    raise exception 'Accès réservé à l''équipe' using errcode = '42501';
  end if;
  if terme is not null then
    terme := '%' || replace(replace(replace(terme, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  return query
  select
    c.id, c.nom_commerce::text, c.adresse::text, c.telephone::text, c.created_at,
    c.logo_url::text, c.activite::text, c.ninea::text, c.rccm::text, c.telephone_pro::text,
    c.email_pro::text, c.ville_region::text, c.devise::text, c.actif,
    greatest(
      (select max(x.created_at) from public.ventes x where x.commercant_id = c.id),
      (select max(x.created_at) from public.depenses x where x.commercant_id = c.id),
      (select max(x.created_at) from public.caisse x where x.commercant_id = c.id)
    ) as derniere_activite,
    count(*) over () as total
  from public.commercants c
  where (
      coalesce(p_filtre, 'tous') not in ('actifs', 'desactives')
      or (p_filtre = 'actifs' and c.actif)
      or (p_filtre = 'desactives' and not c.actif)
    )
    and (terme is null or c.nom_commerce ilike terme or c.activite ilike terme)
  order by
    case when p_tri = 'activite' then null else c.created_at end desc nulls last,
    derniere_activite desc nulls last,
    c.id
  limit least(greatest(coalesce(p_limite, 25), 1), 1000)
  offset greatest(coalesce(p_decalage, 0), 0);
end;
$$;

drop view if exists public.admin_commercants_overview;

-- ---------------------------------------------------------------------
-- Code de l'app : comptes.reinitialiser (corps identique à 20261209195301).
-- Avec is_admin(), un Analyste pouvait réinitialiser le code de n'importe
-- quel compte et en prendre le contrôle. Le message 'interdit' est gardé
-- pour la couche TS ; le code SQLSTATE devient 42501.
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
  if not public.a_permission('comptes.reinitialiser') then
    raise exception using errcode = '42501', message = 'interdit';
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

-- ---------------------------------------------------------------------
-- Mode maintenance : couper le site pour tous est réservé à equipe.gerer.
drop policy if exists "parametres_plateforme_update" on public.parametres_plateforme;
create policy "parametres_plateforme_update"
  on public.parametres_plateforme for update
  to authenticated
  using ((select public.a_permission('equipe.gerer')))
  with check ((select public.a_permission('equipe.gerer')));

-- ---------------------------------------------------------------------
revoke execute on function public.admin_kpis() from public, anon;
revoke execute on function public.admin_ca_par_mois(int) from public, anon;
revoke execute on function public.admin_ca_par_commercant(date, date, uuid[]) from public, anon;
revoke execute on function public.admin_activite_commercants(text, text, integer, integer) from public, anon;
revoke execute on function public.admin_activite_compteurs() from public, anon;
revoke execute on function public.admin_commercants_liste(text, text, text, integer, integer) from public, anon;
revoke execute on function public.admin_reinitialiser_code(uuid, boolean) from public, anon;
grant execute on function public.admin_kpis() to authenticated;
grant execute on function public.admin_ca_par_mois(int) to authenticated;
grant execute on function public.admin_ca_par_commercant(date, date, uuid[]) to authenticated;
grant execute on function public.admin_activite_commercants(text, text, integer, integer) to authenticated;
grant execute on function public.admin_activite_compteurs() to authenticated;
grant execute on function public.admin_commercants_liste(text, text, text, integer, integer) to authenticated;
grant execute on function public.admin_reinitialiser_code(uuid, boolean) to authenticated;
