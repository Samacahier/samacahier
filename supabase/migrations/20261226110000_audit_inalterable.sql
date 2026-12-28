-- Journal d'audit inaltérable : colonnes de contexte, écriture réservée à
-- journaliser_admin(), aucune modification ni suppression possible, lecture
-- selon la permission (audit.voir_tout / audit.voir_siens).
-- Les anciennes lignes gardent ces colonnes à null.

alter table public.admin_logs
  add column role_au_moment text,
  add column cible_type text,
  add column cible_id uuid,
  add column resultat text check (resultat in ('succes', 'refus', 'erreur')),
  add column session_ref text,
  add column motif text;

-- Les fonctions security definer existantes (propriétaire) insèrent toujours ;
-- seuls les clients authentifiés perdent l'écriture directe.
revoke insert, update, delete on public.admin_logs from public, anon, authenticated;
drop policy if exists "admin_logs_insert" on public.admin_logs;
drop policy if exists "admin_logs_select" on public.admin_logs;

create policy "admin_logs_select"
  on public.admin_logs for select to authenticated
  using (
    public.a_permission('audit.voir_tout')
    or (public.a_permission('audit.voir_siens') and admin_id = (select auth.uid()))
  );

-- Seule exception : l'action référentielle ON DELETE SET NULL, qui passe
-- admin_id et/ou commercant_id à null sans toucher aucune autre colonne.
create or replace function public.admin_logs_inalterable()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and (to_jsonb(new) - 'admin_id' - 'commercant_id') = (to_jsonb(old) - 'admin_id' - 'commercant_id')
     and (new.admin_id is not distinct from old.admin_id or new.admin_id is null)
     and (new.commercant_id is not distinct from old.commercant_id or new.commercant_id is null) then
    return new;
  end if;
  raise exception 'Le journal d''audit est inaltérable' using errcode = '42501';
end;
$$;

create trigger admin_logs_inalterable
  before update or delete on public.admin_logs
  for each row execute function public.admin_logs_inalterable();

create trigger admin_logs_inalterable_truncate
  before truncate on public.admin_logs
  for each statement execute function public.admin_logs_inalterable();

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

  insert into public.admin_logs (
    admin_id, action, commercant_id, detail,
    role_au_moment, cible_type, cible_id, resultat, session_ref, motif
  ) values (
    auth.uid(), p_action,
    case when p_cible_type = 'boutique' then p_cible_id end,
    p_detail, v_role, p_cible_type, p_cible_id, p_resultat,
    nullif(current_setting('request.jwt.claims', true), '')::json ->> 'session_id',
    p_motif
  ) returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.journaliser_admin(text, text, uuid, text, text, text) from public, anon;
grant execute on function public.journaliser_admin(text, text, uuid, text, text, text) to authenticated;
