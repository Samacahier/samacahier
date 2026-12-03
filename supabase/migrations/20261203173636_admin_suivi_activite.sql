-- Suivi des commerçants inactifs (demande d'évolution n°4).
--
-- L'admin doit voir, par commerçant : établissement, e-mail, téléphone,
-- date d'inscription, dernière connexion, dernière vente et statut
-- d'activité, filtrer (actifs / inactifs / jamais de vente) et exporter la
-- liste pour les campagnes de relance.
--
-- Règle d'inactivité : la même que l'indicateur « Inactifs (14j) » de la Vue
-- d'ensemble (fonction admin_kpis) — aucune vente, dépense ni mouvement de
-- caisse depuis 14 jours (la date d'inscription compte comme activité pour
-- un compte tout neuf). « Jamais de vente » = aucune vente enregistrée.
--
-- security definer : l'e-mail du compte et la dernière connexion sont dans
-- auth.users, illisible par le rôle authenticated. La fonction vérifie donc
-- elle-même que l'appelant est admin avant de renvoyer quoi que ce soit.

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
  if not public.is_admin() then
    raise exception 'Accès réservé aux administrateurs' using errcode = '42501';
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
  -- Inactifs et « jamais vendu » : les plus anciens d'abord (à relancer en
  -- priorité) ; sinon les plus récemment actifs d'abord.
  order by
    case when p_filtre in ('inactifs', 'jamais_vendu')
      then coalesce(k.derniere_activite, k.inscrit_le) end asc nulls last,
    coalesce(k.derniere_activite, k.inscrit_le) desc nulls last,
    k.id
  limit least(greatest(coalesce(p_limite, 25), 1), 10000)
  offset greatest(coalesce(p_decalage, 0), 0);
end;
$$;

revoke execute on function public.admin_activite_commercants(text, text, integer, integer) from public, anon;
grant execute on function public.admin_activite_commercants(text, text, integer, integer) to authenticated;

-- Compteurs des onglets (actifs / inactifs / jamais de vente).
create or replace function public.admin_activite_compteurs()
returns json
language sql
stable
security invoker
set search_path = public
as $$
  select json_build_object(
    'total', count(*),
    'actifs', count(*) filter (where statut = 'actif'),
    'inactifs', count(*) filter (where statut = 'inactif'),
    'jamais_vendu', count(*) filter (where nombre_ventes = 0)
  )
  from public.admin_activite_commercants('tous', null, 10000, 0);
$$;

revoke execute on function public.admin_activite_compteurs() from public, anon;
grant execute on function public.admin_activite_compteurs() to authenticated;
