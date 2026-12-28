-- Les comptes de l'équipe ne sont pas des boutiques.
--
-- handle_new_user crée aussi une fiche commercants pour chaque membre de
-- l'équipe. admin_definir_actif (puis le bannissement Supabase Auth posé par
-- le site) permettait donc à un support de bloquer la connexion d'un super
-- admin, ou la sienne. Désormais :
--   - admin_definir_actif refuse (42501) sa propre fiche et toute fiche d'un
--     compte présent dans equipe_admin, actif ou non ;
--   - admin_boutiques et admin_noms_boutiques n'affichent plus ces fiches
--     (elles apparaissaient comme des boutiques « jamais vendu »).
-- Signatures, colonnes et droits identiques à 20261226140000.

create or replace function public.admin_definir_actif(
  p_id uuid,
  p_actif boolean,
  p_motif text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.a_permission('boutiques.suspendre') then
    raise exception 'Accès réservé à l''équipe' using errcode = '42501';
  end if;
  if p_actif is null then
    raise exception 'Statut manquant' using errcode = '22023';
  end if;
  if not public.motif_valide(p_motif) then
    raise exception 'Motif obligatoire (au moins 5 caractères)' using errcode = '22023';
  end if;
  if p_id = auth.uid() or exists (select 1 from public.equipe_admin e where e.user_id = p_id) then
    raise exception 'Un compte de l''équipe ne peut pas être suspendu depuis les boutiques'
      using errcode = '42501';
  end if;

  update public.commercants set actif = p_actif where id = p_id;
  if not found then
    raise exception 'Boutique introuvable' using errcode = 'P0002';
  end if;

  perform public.journaliser_admin(
    case when p_actif then 'activation' else 'desactivation' end,
    'boutique', p_id, 'succes',
    case when p_actif then 'Compte réactivé' else 'Compte désactivé' end,
    btrim(p_motif)
  );
  return p_actif;
end;
$$;

create or replace function public.admin_boutiques(
  p_recherche text default null,
  p_statut text default 'tous',
  p_limite integer default 25,
  p_decalage integer default 0
)
returns table (
  id uuid,
  nom_commerce text,
  telephone_pro text,
  actif boolean,
  cree_le timestamptz,
  derniere_activite timestamptz,
  nb_ventes bigint,
  nb_produits bigint,
  nb_total bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_statut text := coalesce(p_statut, 'tous');
  terme text := nullif(trim(coalesce(p_recherche, '')), '');
  chiffres text;
begin
  if not public.a_permission('boutiques.voir') then
    raise exception 'Accès réservé à l''équipe' using errcode = '42501';
  end if;
  if v_statut not in ('tous', 'active', 'suspendue', 'jamais_vendu', 'inactive_14j') then
    raise exception 'Statut inconnu : %', v_statut using errcode = '22023';
  end if;

  if terme is not null then
    -- Saisie qui ressemble à un numéro : comparée aux chiffres seuls des
    -- téléphones, sans l'indicatif 221.
    if terme ~ '^[0-9 +().-]+$' then
      chiffres := regexp_replace(terme, '\D', '', 'g');
      if length(chiffres) = 12 and left(chiffres, 3) = '221' then
        chiffres := substr(chiffres, 4);
      end if;
      if length(chiffres) < 3 then
        chiffres := null;
      end if;
    end if;
    -- % et _ tapés par l'équipe sont cherchés tels quels.
    terme := '%' || replace(replace(replace(terme, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  return query
  with base as (
    select
      c.id,
      c.nom_commerce::text as nom_commerce,
      c.telephone_pro::text as telephone_pro,
      c.actif,
      c.created_at as cree_le,
      greatest(
        (select max(x.created_at) from public.ventes x where x.commercant_id = c.id),
        (select max(x.created_at) from public.depenses x where x.commercant_id = c.id),
        (select max(x.created_at) from public.caisse x where x.commercant_id = c.id)
      ) as derniere_activite,
      (select count(*) from public.ventes x where x.commercant_id = c.id) as nb_ventes,
      (select count(*) from public.stocks x where x.commercant_id = c.id) as nb_produits
    from public.commercants c
    where not exists (select 1 from public.equipe_admin e where e.user_id = c.id)
      and (terme is null
       or c.nom_commerce ilike terme
       or (chiffres is not null and (
             regexp_replace(coalesce(c.telephone_pro, ''), '\D', '', 'g') like '%' || chiffres || '%'
          or regexp_replace(coalesce(c.telephone, ''), '\D', '', 'g') like '%' || chiffres || '%')))
  )
  select
    b.id, b.nom_commerce, b.telephone_pro, b.actif, b.cree_le, b.derniere_activite,
    b.nb_ventes, b.nb_produits,
    count(*) over () as nb_total
  from base b
  where v_statut = 'tous'
     or (v_statut = 'suspendue' and not b.actif)
     or (v_statut = 'jamais_vendu' and b.nb_ventes = 0)
     or (v_statut = 'inactive_14j'
         and coalesce(b.derniere_activite, b.cree_le) < now() - interval '14 days')
     or (v_statut = 'active' and b.actif
         and coalesce(b.derniere_activite, b.cree_le) >= now() - interval '14 days')
  order by coalesce(b.derniere_activite, b.cree_le) desc nulls last, b.id
  limit least(greatest(coalesce(p_limite, 25), 1), 100)
  offset greatest(coalesce(p_decalage, 0), 0);
end;
$$;

create or replace function public.admin_noms_boutiques(p_ids uuid[])
returns table (id uuid, nom_commerce text)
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
  select c.id, c.nom_commerce::text
  from public.commercants c
  where (p_ids is null or c.id = any (p_ids))
    and not exists (select 1 from public.equipe_admin e where e.user_id = c.id)
  order by c.nom_commerce, c.id;
end;
$$;

-- create or replace garde les droits ; rappelés pour lecture.
revoke execute on function public.admin_definir_actif(uuid, boolean, text) from public, anon;
revoke execute on function public.admin_boutiques(text, text, integer, integer) from public, anon;
revoke execute on function public.admin_noms_boutiques(uuid[]) from public, anon;
grant execute on function public.admin_definir_actif(uuid, boolean, text) to authenticated;
grant execute on function public.admin_boutiques(text, text, integer, integer) to authenticated;
grant execute on function public.admin_noms_boutiques(uuid[]) to authenticated;
