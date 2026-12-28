-- Équipe admin : rôles (super_admin / support / analyste) et permissions.
-- is_admin() devient « membre actif de l'équipe », ce qui garde fonctionnelles
-- toutes les politiques RLS et fonctions existantes. Seule definir_role_equipe()
-- écrit dans equipe_admin.

create table public.equipe_admin (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  role text not null check (role in ('super_admin', 'support', 'analyste')),
  actif boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Les admins existants (profiles.role = 'admin') deviennent super admins.
insert into public.equipe_admin (user_id, role)
  select id, 'super_admin' from public.profiles where role = 'admin'
  on conflict (user_id) do nothing;

alter table public.equipe_admin enable row level security;
revoke all on public.equipe_admin from public, anon, authenticated;
grant select on public.equipe_admin to authenticated;

create or replace function public.role_equipe()
returns text
language sql
security definer
set search_path = public
stable
as $$
  select role from public.equipe_admin where user_id = auth.uid() and actif;
$$;

create or replace function public.a_permission(p text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(
    public.role_equipe() = any (
      case p
        when 'tableau_bord.voir' then array['super_admin', 'support', 'analyste']
        when 'boutiques.voir' then array['super_admin', 'support']
        when 'boutiques.suspendre' then array['super_admin', 'support']
        when 'comptes.reinitialiser' then array['super_admin', 'support']
        when 'donnees_privees.ouvrir' then array['super_admin', 'support']
        when 'equipe.gerer' then array['super_admin']
        when 'audit.voir_tout' then array['super_admin']
        when 'audit.voir_siens' then array['support']
        else array[]::text[]
      end
    ),
    false
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select public.role_equipe() is not null;
$$;

create policy "equipe_admin_select"
  on public.equipe_admin for select to authenticated
  using (user_id = (select auth.uid()) or public.a_permission('equipe.gerer'));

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

  insert into public.equipe_admin (user_id, role, actif)
    values (p_user, p_role, coalesce(p_actif, true))
    on conflict (user_id) do update
      set role = excluded.role, actif = excluded.actif, updated_at = now();

  if not exists (select 1 from public.equipe_admin where role = 'super_admin' and actif) then
    raise exception 'Il doit rester au moins un super admin actif' using errcode = 'P0001';
  end if;
end;
$$;

revoke execute on function public.role_equipe() from public, anon;
revoke execute on function public.a_permission(text) from public, anon;
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.definir_role_equipe(uuid, text, boolean) from public, anon;
grant execute on function public.role_equipe() to authenticated;
grant execute on function public.a_permission(text) to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.definir_role_equipe(uuid, text, boolean) to authenticated;
