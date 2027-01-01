-- Comptage de la caisse en fin de journée, saisi depuis le site.
create table public.clotures (
  id uuid primary key default gen_random_uuid(),
  commercant_id uuid not null default auth.uid() references public.commercants (id) on delete cascade,
  jour date not null,
  compte numeric not null check (compte >= 0),
  -- Ce que le cahier attendait au moment du comptage.
  attendu numeric not null,
  updated_at timestamptz not null default now(),
  -- Recompter le même jour remplace le comptage.
  unique (commercant_id, jour)
);

alter table public.clotures enable row level security;

create policy "clotures_select" on public.clotures
  for select to authenticated using (commercant_id = (select auth.uid()));
create policy "clotures_insert" on public.clotures
  for insert to authenticated with check (commercant_id = (select auth.uid()));
create policy "clotures_update" on public.clotures
  for update to authenticated
  using (commercant_id = (select auth.uid()))
  with check (commercant_id = (select auth.uid()));

revoke all on public.clotures from anon, authenticated;
grant select, insert, update on public.clotures to authenticated;
