-- Historique des mouvements de stock hors ventes (réception, casse, perte, comptage).
-- Les ventes ont déjà leur table (vente_lignes). Table en ajout seul : le client
-- ne peut ni modifier ni supprimer un mouvement (un renvoi est ignoré, voir
-- ignoreDuplicates dans l'app). Le stock lui-même voyage toujours en deltas.
create table public.mouvements_stock (
  id uuid primary key default gen_random_uuid(),
  commercant_id uuid not null default auth.uid() references public.commercants (id) on delete cascade,
  produit_id uuid not null references public.stocks (id) on delete cascade,
  type text not null check (type in ('reception', 'casse', 'perte', 'comptage')),
  quantite integer not null,
  prix_achat numeric check (prix_achat is null or prix_achat > 0),
  groupe_id uuid,
  created_at timestamptz not null default now(),
  constraint mouvements_stock_signe check (
    quantite <> 0
    and (type <> 'reception' or quantite > 0)
    and (type not in ('casse', 'perte') or quantite < 0)
  )
);

create index mouvements_stock_commercant_date_idx
  on public.mouvements_stock (commercant_id, created_at desc);
-- Historique d'un produit (fiche produit) et suppression en cascade.
create index mouvements_stock_produit_idx
  on public.mouvements_stock (produit_id);

alter table public.mouvements_stock enable row level security;

create policy "mouvements_stock_select" on public.mouvements_stock
  for select to authenticated
  using (commercant_id = (select auth.uid()) or public.is_admin());

-- Le produit doit appartenir au même commerçant (même garde que vente_lignes).
create policy "mouvements_stock_insert" on public.mouvements_stock
  for insert to authenticated
  with check (
    commercant_id = (select auth.uid())
    and exists (
      select 1 from public.stocks s
      where s.id = produit_id and s.commercant_id = mouvements_stock.commercant_id
    )
  );

-- Pas d'accès anon ; pas de update ni delete pour le client.
grant select, insert on public.mouvements_stock to authenticated;
