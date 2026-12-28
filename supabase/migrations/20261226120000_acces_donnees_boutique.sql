-- Accès motivé et limité aux données privées des boutiques.
-- Un membre de l'équipe ne lit les données commerciales d'une boutique
-- (ventes, crédits, clients…) que pendant 30 minutes, pour une seule boutique
-- à la fois, après avoir donné un motif journalisé. Aucun membre n'écrit plus
-- ces données : seul le commerçant propriétaire les modifie.

create table public.acces_donnees_boutique (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.profiles (id) on delete cascade,
  commercant_id uuid not null references public.commercants (id) on delete cascade,
  motif text not null,
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null
);

-- acces_valide() est appelée par ligne dans les RLS : recherche par index.
create index acces_donnees_boutique_admin_boutique_expire
  on public.acces_donnees_boutique (admin_id, commercant_id, expire_le);

-- Aucun accès direct : écriture par ouvrir_acces_boutique(), lecture par acces_valide().
alter table public.acces_donnees_boutique enable row level security;
revoke all on public.acces_donnees_boutique from public, anon, authenticated;

-- La permission est revérifiée à chaque appel : un membre désactivé ou
-- rétrogradé perd aussitôt l'accès, même avant l'expiration.
create or replace function public.acces_valide(p_commercant uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select public.a_permission('donnees_privees.ouvrir')
    and exists (
      select 1 from public.acces_donnees_boutique
      where admin_id = auth.uid()
        and commercant_id = p_commercant
        and expire_le > now()
    );
$$;

-- Les refus (rôle, motif) lèvent une erreur : tout ce que la fonction aurait
-- écrit est annulé avec la transaction, donc ils sont journalisés côté serveur
-- applicatif, pas ici.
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
  if char_length(v_motif) < 5 then
    raise exception 'Un motif d''au moins 5 caractères est obligatoire' using errcode = '22023';
  end if;
  if not exists (select 1 from public.commercants where id = p_commercant) then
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

revoke execute on function public.acces_valide(uuid) from public, anon;
revoke execute on function public.ouvrir_acces_boutique(uuid, text) from public, anon;
grant execute on function public.acces_valide(uuid) to authenticated;
grant execute on function public.ouvrir_acces_boutique(uuid, text) to authenticated;

-- Tables commerciales : lecture = propriétaire ou autorisation en cours ;
-- écriture = propriétaire seul. Les policies d'insert n'avaient pas de branche
-- admin et restent inchangées.
do $$
declare
  t text;
begin
  foreach t in array array['ventes', 'depenses', 'caisse', 'stocks', 'creances', 'clients', 'fournisseurs'] loop
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);

    execute format(
      'create policy %I on public.%I for select using (commercant_id = (select auth.uid()) or public.acces_valide(commercant_id))',
      t || '_select', t);
    execute format(
      'create policy %I on public.%I for update using (commercant_id = (select auth.uid())) with check (commercant_id = (select auth.uid()))',
      t || '_update', t);
    execute format(
      'create policy %I on public.%I for delete using (commercant_id = (select auth.uid()))',
      t || '_delete', t);
  end loop;
end;
$$;

-- vente_lignes : même règle, en gardant le contrôle du produit (même boutique).
drop policy if exists "vente_lignes_select" on public.vente_lignes;
drop policy if exists "vente_lignes_update" on public.vente_lignes;
drop policy if exists "vente_lignes_delete" on public.vente_lignes;

create policy "vente_lignes_select" on public.vente_lignes
  for select
  using (commercant_id = (select auth.uid()) or public.acces_valide(commercant_id));

create policy "vente_lignes_update" on public.vente_lignes
  for update
  using (commercant_id = (select auth.uid()))
  with check (
    commercant_id = (select auth.uid())
    and (
      produit_id is null
      or exists (
        select 1 from public.stocks s
        where s.id = produit_id and s.commercant_id = vente_lignes.commercant_id
      )
    )
  );

create policy "vente_lignes_delete" on public.vente_lignes
  for delete
  using (commercant_id = (select auth.uid()));

-- Identité des boutiques : lecture avec boutiques.voir (l'Analyste n'en a
-- pas) ; sur la fiche d'un autre, boutiques.suspendre ne permet de changer
-- que « actif » (garanti par le trigger proteger_actif_commercant).
-- Aucune suppression par l'équipe : un compte se supprime via l'API Auth
-- (service_role), en cascade.
drop policy if exists "commercants_select" on public.commercants;
drop policy if exists "commercants_update" on public.commercants;
drop policy if exists "commercants_delete" on public.commercants;

create policy "commercants_select" on public.commercants
  for select
  using (id = (select auth.uid()) or (select public.a_permission('boutiques.voir')));

create policy "commercants_update" on public.commercants
  for update
  using (id = (select auth.uid()) or (select public.a_permission('boutiques.suspendre')))
  with check (id = (select auth.uid()) or (select public.a_permission('boutiques.suspendre')));

-- Profils : lecture avec boutiques.voir ; chacun ne modifie que le sien
-- (aucune fonction admin n'écrit le profil d'un autre compte).
drop policy if exists "profiles_select" on public.profiles;
drop policy if exists "profiles_update" on public.profiles;

create policy "profiles_select" on public.profiles
  for select
  using (id = (select auth.uid()) or (select public.a_permission('boutiques.voir')));

create policy "profiles_update" on public.profiles
  for update
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Triggers de protection : is_admin() vaut désormais pour tout membre,
-- Analyste compris ; ils exigent la permission correspondante.
create or replace function public.proteger_role_profil()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if new.role is distinct from old.role
     and current_user in ('anon', 'authenticated')
     and not public.a_permission('equipe.gerer') then
    raise exception 'Le rôle d''un compte ne peut être modifié que par un administrateur'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.proteger_actif_commercant()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  -- Fiche d'un autre (équipe) : seule l'activation peut changer, jamais les
  -- infos ni les soldes. Les fonctions security definer (current_user =
  -- propriétaire) et service_role ne sont pas concernées.
  if current_user in ('anon', 'authenticated')
     and old.id is distinct from auth.uid()
     and (to_jsonb(new) - 'actif') is distinct from (to_jsonb(old) - 'actif') then
    raise exception 'L''équipe ne peut modifier que l''activation d''une boutique'
      using errcode = '42501';
  end if;
  if current_user in ('anon', 'authenticated')
     and not public.a_permission('boutiques.suspendre')
     and (new.actif is distinct from old.actif
          or new.admin_notifie is distinct from old.admin_notifie
          or new.created_at is distinct from old.created_at) then
    raise exception 'Ces informations du compte ne peuvent être modifiées que par un administrateur'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
