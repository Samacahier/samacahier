-- Tableau de bord v2.
--
-- 1. Les comptes de l'équipe ne sont pas des boutiques : handle_new_user crée
--    une fiche commercants pour chaque membre (actif ou non) de equipe_admin.
--    admin_kpis, admin_activite_compteurs et admin_activite_commercants les
--    excluent désormais, comme admin_boutiques (20261226141000).
--    Les montants (ca_cumule_mois, admin_ca_par_mois) ne changent pas : ce sont
--    des totaux de toute la plateforme, sans détail par boutique.
-- 2. admin_kpis ajoute, sans retirer aucune clé :
--      actives_14j  : compte actif et activité sur les 14 derniers jours
--                     (même règle que le filtre « active » de admin_boutiques) ;
--      jamais_vendu : inscrits sans aucune vente ;
--      suspendus    : actif = false ;
--      nouveaux_30j : inscrits depuis 30 jours ;
--      retention    : part (0 à 1, 4 décimales) des boutiques actives le mois
--                     précédent qui sont encore actives ce mois-ci ; null si
--                     aucune boutique n'était active le mois précédent.
--    « Active pendant un mois » : au moins une vente, une dépense ou un
--    mouvement de caisse créé pendant ce mois calendaire — les mêmes sources
--    que la dernière activité utilisée partout. L'inscription seule ne compte
--    pas : la rétention mesure l'usage. Le mois en cours est incomplet, donc la
--    rétention est basse en début de mois.
-- 3. admin_dernieres_inscriptions(p_limite) : noms et dates des dernières
--    boutiques inscrites, pour boutiques.voir (l'Analyste ne voit aucun nom).
-- Signatures, colonnes et droits des fonctions existantes inchangés.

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
  boutiques as (
    select c.id, c.actif, c.created_at
    from public.commercants c
    where not exists (select 1 from public.equipe_admin e where e.user_id = c.id)
  ),
  activites as (
    select commercant_id, created_at from public.ventes
    union all
    select commercant_id, created_at from public.depenses
    union all
    select commercant_id, created_at from public.caisse
  ),
  derniere_activite as (
    select commercant_id, max(created_at) as derniere
    from activites
    group by commercant_id
  ),
  etat as (
    select b.*, coalesce(d.derniere, b.created_at) as reference
    from boutiques b
    left join derniere_activite d on d.commercant_id = b.id
  ),
  actives_mois_precedent as (
    select distinct a.commercant_id
    from activites a
    join boutiques b on b.id = a.commercant_id
    where a.created_at >= date_trunc('month', now()) - interval '1 month'
      and a.created_at < date_trunc('month', now())
  ),
  retenues as (
    select count(*) as nb
    from actives_mois_precedent p
    where exists (
      select 1 from activites a
      where a.commercant_id = p.commercant_id
        and a.created_at >= date_trunc('month', now())
    )
  ),
  jours as (
    select generate_series(
      (now() at time zone 'utc')::date - 29,
      (now() at time zone 'utc')::date,
      interval '1 day'
    )::date as jour
  )
  select json_build_object(
    'total_commercants', (select count(*) from boutiques),
    'commercants_actifs', (select count(*) from boutiques where actif),
    'ca_cumule_mois', (
      select coalesce(sum(montant_total), 0)
      from public.ventes
      where date_vente >= date_trunc('month', current_date)::date
        and date_vente < (date_trunc('month', current_date) + interval '1 month')::date
    ),
    'nouveaux_inscrits_7j', (
      select count(*) from boutiques where created_at >= now() - interval '7 days'
    ),
    'inactifs_14j', (
      select count(*) from etat where reference < now() - interval '14 days'
    ),
    'inscriptions_par_jour', (
      select json_agg(json_build_object('date', j.jour, 'count', coalesce(n.nb, 0)) order by j.jour)
      from jours j
      left join (
        select (created_at at time zone 'utc')::date as jour, count(*) as nb
        from boutiques
        where created_at >= now() - interval '31 days'
        group by 1
      ) n on n.jour = j.jour
    ),
    'actives_14j', (
      select count(*) from etat where actif and reference >= now() - interval '14 days'
    ),
    'jamais_vendu', (
      select count(*) from boutiques b
      where not exists (select 1 from public.ventes v where v.commercant_id = b.id)
    ),
    'suspendus', (select count(*) from boutiques where not actif),
    'nouveaux_30j', (
      select count(*) from boutiques where created_at >= now() - interval '30 days'
    ),
    'retention', (
      select case when count(*) = 0 then null
                  else round((select nb from retenues)::numeric / count(*), 4) end
      from actives_mois_precedent
    )
  )
  into resultat;

  return resultat;
end;
$$;

-- ---------------------------------------------------------------------
-- Compteurs des onglets : corps de 20261226130000, membres de l'équipe exclus.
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
    where not exists (select 1 from public.equipe_admin e where e.user_id = c.id)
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
-- Suivi d'activité par boutique : corps de 20261226130000, membres exclus.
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
    where not exists (select 1 from public.equipe_admin e where e.user_id = c.id)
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
-- Dernières inscriptions (Vue d'ensemble) : noms, donc boutiques.voir.
-- Limite par défaut 10, plafonnée à 20.
create or replace function public.admin_dernieres_inscriptions(p_limite integer default 10)
returns table (id uuid, nom_commerce text, cree_le timestamptz)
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
  select c.id, c.nom_commerce::text, c.created_at
  from public.commercants c
  where not exists (select 1 from public.equipe_admin e where e.user_id = c.id)
  order by c.created_at desc, c.id
  limit least(greatest(coalesce(p_limite, 10), 1), 20);
end;
$$;

revoke execute on function public.admin_kpis() from public, anon;
revoke execute on function public.admin_activite_compteurs() from public, anon;
revoke execute on function public.admin_activite_commercants(text, text, integer, integer) from public, anon;
revoke execute on function public.admin_dernieres_inscriptions(integer) from public, anon;
grant execute on function public.admin_kpis() to authenticated;
grant execute on function public.admin_activite_compteurs() to authenticated;
grant execute on function public.admin_activite_commercants(text, text, integer, integer) to authenticated;
grant execute on function public.admin_dernieres_inscriptions(integer) to authenticated;
