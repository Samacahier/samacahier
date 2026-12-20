-- Un seul téléphone par compte (app mobile), comme WhatsApp et Wave.
-- La table n'est jamais exposée : seules les fonctions ci-dessous, réservées au rôle
-- service_role (Edge Function « acces »), y touchent. Aucun droit pour anon / authenticated,
-- et aucune règle RLS : l'app ne lit ni n'écrit cette table, elle reçoit seulement
-- « autre_appareil » de la fonction « acces ».
-- Exception : admin_delier_appareil, pour le support (téléphone perdu ou volé).

create table if not exists public.appareils (
  commercant_id uuid primary key references auth.users(id) on delete cascade,
  appareil_id   text not null check (appareil_id ~ '^[A-Za-z0-9-]{8,64}$'),
  modele        text not null default 'Téléphone' check (char_length(modele) <= 60),
  lie_le        timestamptz not null default now()
);

alter table public.appareils enable row level security;
revoke all on public.appareils from public, anon, authenticated;
grant all on public.appareils to service_role;

-- Lie ce téléphone au compte s'il n'en a pas, ou vérifie que c'est le bon.
-- Renvoie : 'lie' (premier téléphone, ou lié à l'instant), 'identique', 'autre_appareil'.
-- Atomique : deux connexions simultanées depuis deux téléphones n'en lient qu'un.
-- Erreur (message) : appareil_requis.
create or replace function public.lier_appareil(p_user_id uuid, p_appareil_id text, p_modele text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actuel text;
begin
  if p_appareil_id is null or p_appareil_id !~ '^[A-Za-z0-9-]{8,64}$' then
    raise exception using errcode = 'P0001', message = 'appareil_requis';
  end if;

  insert into public.appareils (commercant_id, appareil_id, modele)
  values (p_user_id, p_appareil_id, left(coalesce(nullif(btrim(p_modele), ''), 'Téléphone'), 60))
  on conflict (commercant_id) do nothing;
  if found then
    return 'lie';
  end if;

  select a.appareil_id into v_actuel from public.appareils a where a.commercant_id = p_user_id;
  if v_actuel = p_appareil_id then
    return 'identique';
  end if;
  return 'autre_appareil';
end;
$$;

-- « Délier » depuis le téléphone lui-même : ne supprime que si c'est bien lui.
-- Renvoie true si le compte est maintenant libre (délié, ou déjà libre).
create or replace function public.delier_appareil(p_user_id uuid, p_appareil_id text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actuel text;
begin
  select a.appareil_id into v_actuel from public.appareils a where a.commercant_id = p_user_id;
  if not found then
    return true;
  end if;
  if v_actuel is distinct from p_appareil_id then
    return false;
  end if;
  delete from public.appareils where commercant_id = p_user_id;
  return true;
end;
$$;

-- Support : libère le compte quand l'ancien téléphone est perdu ou volé. Admin seulement.
-- Penser à réinitialiser aussi le code d'accès (admin_reinitialiser_code).
create or replace function public.admin_delier_appareil(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception using errcode = 'P0001', message = 'interdit';
  end if;
  delete from public.appareils where commercant_id = p_user_id;
end;
$$;

-- Coupe toutes les sessions du compte (téléphone perdu, nouveau téléphone lié) : le jeton
-- de l'ancien téléphone ne marche plus, même s'il n'a pas encore expiré.
create or replace function public.couper_sessions(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  delete from auth.sessions where user_id = p_user_id; -- les jetons de rafraîchissement suivent (cascade)
end;
$$;

revoke all on function public.lier_appareil(uuid, text, text) from public, anon, authenticated;
revoke all on function public.delier_appareil(uuid, text) from public, anon, authenticated;
revoke all on function public.couper_sessions(uuid) from public, anon, authenticated;
revoke all on function public.admin_delier_appareil(uuid) from public, anon;
grant execute on function public.lier_appareil(uuid, text, text) to service_role;
grant execute on function public.delier_appareil(uuid, text) to service_role;
grant execute on function public.couper_sessions(uuid) to service_role;
grant execute on function public.admin_delier_appareil(uuid) to authenticated;
