-- Boutiques côté équipe : liste filtrée, fiche, suspension, sans lecture
-- directe de la table commercants.
--
-- Jusqu'ici commercants_select donnait la ligne entière (soldes initiaux de
-- caisse et de poche compris) à tout porteur de boutiques.voir. La policy
-- devient « propriétaire seul » et l'équipe passe par des fonctions
-- security definer, chacune gardée par sa permission :
--   - admin_boutiques       : liste paginée (remplace admin_commercants_liste) ;
--   - admin_fiche_boutique  : identité et compteurs d'une boutique ;
--   - admin_noms_boutiques  : noms (journal, rapports) ;
--   - admin_definir_actif   : seule voie de suspension / réactivation ;
--   - admin_soldes_initiaux : soldes initiaux, seulement avec une
--                             autorisation motivée en cours (acces_valide) ;
--   - acces_expiration      : fin de l'autorisation en cours (compte à rebours).
-- Aucune de ces fonctions, sauf admin_soldes_initiaux, ne renvoie de montant.
-- admin_reinitialiser_code reçoit le motif et journalise par journaliser_admin :
-- une seule ligne de journal par réinitialisation, motif compris.

-- ---------------------------------------------------------------------
-- Policies : propriétaire seul.
drop policy if exists "commercants_select" on public.commercants;
drop policy if exists "commercants_update" on public.commercants;

create policy "commercants_select" on public.commercants
  for select
  using (id = (select auth.uid()));

-- Le propriétaire ne peut toujours pas changer son « actif »
-- (trigger proteger_actif_commercant).
create policy "commercants_update" on public.commercants
  for update
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- Motif d'une action sensible : au moins 5 caractères hors espaces, même
-- règle que motifValide() côté site.
create or replace function public.motif_valide(p_motif text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select length(regexp_replace(coalesce(p_motif, ''), '\s', '', 'g')) >= 5;
$$;

-- ---------------------------------------------------------------------
-- Liste des boutiques. Statuts :
--   active       : compte actif et activité (vente, dépense, caisse) dans les
--                  14 derniers jours (date d'inscription à défaut) ;
--   suspendue    : compte désactivé ;
--   jamais_vendu : aucune vente enregistrée ;
--   inactive_14j : aucune activité depuis 14 jours (même règle que admin_kpis).
-- Recherche : nom du commerce, ou téléphone quel que soit le format saisi
-- (« 77 123 45 67 », « +221771234567 »…). Tri : dernière activité, la plus
-- récente d'abord. nb_total : nombre de lignes du filtre, pour la pagination.
drop function if exists public.admin_commercants_liste(text, text, text, integer, integer);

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
    where terme is null
       or c.nom_commerce ilike terme
       or (chiffres is not null and (
             regexp_replace(coalesce(c.telephone_pro, ''), '\D', '', 'g') like '%' || chiffres || '%'
          or regexp_replace(coalesce(c.telephone, ''), '\D', '', 'g') like '%' || chiffres || '%'))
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

-- ---------------------------------------------------------------------
-- Fiche d'une boutique : identité, statut, dates et compteurs. Aucun
-- montant (ni soldes initiaux, ni CA). 0 ligne si la boutique n'existe pas.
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
  where c.id = p_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Noms des boutiques demandées (null : toutes, par nom), pour le journal et
-- les rapports.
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
  where p_ids is null or c.id = any (p_ids)
  order by c.nom_commerce, c.id;
end;
$$;

-- ---------------------------------------------------------------------
-- Suspension / réactivation : seule voie pour l'équipe. Le motif est exigé
-- ici aussi, et l'action est journalisée dans la même transaction (le site
-- n'écrit plus de ligne de succès). Le blocage de connexion Supabase Auth
-- reste posé par le site, après cet appel.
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

-- ---------------------------------------------------------------------
-- Soldes initiaux de caisse et de poche : données d'argent, donc seulement
-- avec une autorisation motivée en cours sur CETTE boutique.
create or replace function public.admin_soldes_initiaux(p_id uuid)
returns table (solde_initial_caisse numeric, solde_initial_poche numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if not public.acces_valide(p_id) then
    raise exception 'Autorisation d''accès requise' using errcode = '42501';
  end if;

  return query
  select c.solde_initial_caisse::numeric, c.solde_initial_poche::numeric
  from public.commercants c
  where c.id = p_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Fin de l'autorisation en cours du membre sur cette boutique, ou null.
-- Même règle que acces_valide (permission revérifiée à chaque appel).
create or replace function public.acces_expiration(p_commercant uuid)
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select max(a.expire_le)
  from public.acces_donnees_boutique a
  where public.a_permission('donnees_privees.ouvrir')
    and a.admin_id = auth.uid()
    and a.commercant_id = p_commercant
    and a.expire_le > now();
$$;

-- ---------------------------------------------------------------------
-- Code de l'app : le motif est passé à la fonction, qui journalise par
-- journaliser_admin (rôle, cible, motif). Corps identique à 20261226130000
-- sinon. Les appels sans motif restent valides.
drop function if exists public.admin_reinitialiser_code(uuid, boolean);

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
  v_motif text := nullif(btrim(coalesce(p_motif, '')), '');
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
revoke execute on function public.motif_valide(text) from public, anon;
revoke execute on function public.admin_boutiques(text, text, integer, integer) from public, anon;
revoke execute on function public.admin_fiche_boutique(uuid) from public, anon;
revoke execute on function public.admin_noms_boutiques(uuid[]) from public, anon;
revoke execute on function public.admin_definir_actif(uuid, boolean, text) from public, anon;
revoke execute on function public.admin_soldes_initiaux(uuid) from public, anon;
revoke execute on function public.acces_expiration(uuid) from public, anon;
revoke execute on function public.admin_reinitialiser_code(uuid, boolean, text) from public, anon;
grant execute on function public.motif_valide(text) to authenticated;
grant execute on function public.admin_boutiques(text, text, integer, integer) to authenticated;
grant execute on function public.admin_fiche_boutique(uuid) to authenticated;
grant execute on function public.admin_noms_boutiques(uuid[]) to authenticated;
grant execute on function public.admin_definir_actif(uuid, boolean, text) to authenticated;
grant execute on function public.admin_soldes_initiaux(uuid) to authenticated;
grant execute on function public.acces_expiration(uuid) to authenticated;
grant execute on function public.admin_reinitialiser_code(uuid, boolean, text) to authenticated;
