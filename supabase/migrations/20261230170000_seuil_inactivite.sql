-- Durée d'inactivité réglable (cahier des charges, module 11) et nom du
-- commerçant dans le suivi d'activité.
--
-- Un seul réglage pour toute la plateforme, afin que l'équipe lise partout les
-- mêmes chiffres. Les clés « actives_14j », « inactifs_14j » et le statut
-- « inactive_14j » gardent leur nom : ce ne sont que des identifiants.

alter table public.parametres_plateforme
  add column if not exists jours_inactivite integer not null default 14
  check (jours_inactivite between 1 and 365);

create or replace function public.seuil_inactivite()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select jours_inactivite from public.parametres_plateforme where id = 1), 14);
$$;

create or replace function public.admin_definir_inactivite(p_jours integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.a_permission('equipe.gerer') then
    raise exception 'Action réservée aux super admins' using errcode = '42501';
  end if;
  if p_jours is null or p_jours not between 1 and 365 then
    raise exception 'La durée doit être entre 1 et 365 jours' using errcode = '22023';
  end if;

  update public.parametres_plateforme
     set jours_inactivite = p_jours, updated_at = now(), updated_by = auth.uid()
   where id = 1;

  perform public.journaliser_admin(
    'reglage_inactivite', 'plateforme', null, 'succes',
    'Inactivité après ' || p_jours || ' jours'
  );
  return p_jours;
end;
$$;

do $$
declare
  nom text;
  def text;
begin
  foreach nom in array array['admin_kpis', 'admin_activite_compteurs', 'admin_boutiques'] loop
    select pg_get_functiondef(p.oid) into strict def
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = nom;
    if position('interval ''14 days''' in def) = 0 then
      raise exception 'Seuil de 14 jours introuvable dans %', nom;
    end if;
    execute replace(def, 'interval ''14 days''', 'make_interval(days => public.seuil_inactivite())');
  end loop;
end;
$$;

drop function public.admin_activite_commercants(text, text, integer, integer);

create function public.admin_activite_commercants(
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
  total bigint,
  nom_commercant text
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
      c.actif as compte_actif,
      p.nom::text as nom_commercant
    from public.commercants c
    left join auth.users u on u.id = c.id
    left join public.profiles p on p.id = c.id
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
        when coalesce(b.derniere_activite, b.inscrit_le) < now() - make_interval(days => public.seuil_inactivite()) then 'inactif'
        else 'actif'
      end as statut
    from base b
  )
  select
    k.id, k.nom_commerce, k.email, k.telephone, k.inscrit_le, k.derniere_connexion,
    k.derniere_vente, k.derniere_activite, k.nombre_ventes, k.statut, k.compte_actif,
    count(*) over () as total, k.nom_commercant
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
      or k.nom_commercant ilike terme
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

revoke execute on function public.seuil_inactivite() from public, anon;
revoke execute on function public.admin_definir_inactivite(integer) from public, anon;
revoke execute on function public.admin_activite_commercants(text, text, integer, integer) from public, anon;
grant execute on function public.seuil_inactivite() to authenticated;
grant execute on function public.admin_definir_inactivite(integer) to authenticated;
grant execute on function public.admin_activite_commercants(text, text, integer, integer) to authenticated;
