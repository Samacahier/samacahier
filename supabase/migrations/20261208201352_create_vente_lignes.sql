-- Panier multi-produits : une vente = 1..n lignes (évolution n°1).
-- Les colonnes produit_id / description / quantite / prix_unitaire de `ventes`
-- sont CONSERVÉES (V1 et admin continuent de fonctionner). Les nouvelles ventes
-- du panier y portent un résumé ; le détail vit dans `vente_lignes`.
-- Les ventes existantes sont reprises en une ligne chacune (rétro-remplissage).

-- Permet la clé étrangère composite (vente_id, commercant_id) : une ligne ne
-- peut jamais appartenir à un autre commerçant que sa vente.
alter table public.ventes
  add constraint ventes_id_commercant_unique unique (id, commercant_id);

create table public.vente_lignes (
  id uuid primary key default gen_random_uuid(),
  vente_id uuid not null,
  commercant_id uuid not null references public.commercants (id) on delete cascade,
  produit_id uuid references public.stocks (id) on delete set null,
  -- Nom figé au moment de la vente (le produit peut être renommé ou supprimé).
  description text not null,
  quantite numeric not null default 1 check (quantite > 0),
  prix_unitaire numeric not null check (prix_unitaire >= 0),
  montant numeric generated always as (quantite * prix_unitaire) stored,
  created_at timestamptz not null default now(),
  constraint vente_lignes_vente_fk
    foreign key (vente_id, commercant_id)
    references public.ventes (id, commercant_id) on delete cascade
);

create index vente_lignes_vente_id_idx on public.vente_lignes (vente_id);
create index vente_lignes_commercant_id_idx on public.vente_lignes (commercant_id);
create index vente_lignes_produit_id_idx on public.vente_lignes (produit_id)
  where produit_id is not null;

alter table public.vente_lignes enable row level security;

create policy "vente_lignes_select"
  on public.vente_lignes for select
  using (commercant_id = auth.uid() or public.is_admin());

-- Le produit référencé doit appartenir au même commerçant.
create policy "vente_lignes_insert"
  on public.vente_lignes for insert
  with check (
    commercant_id = auth.uid()
    and (
      produit_id is null
      or exists (
        select 1 from public.stocks s
        where s.id = produit_id and s.commercant_id = auth.uid()
      )
    )
  );

create policy "vente_lignes_update"
  on public.vente_lignes for update
  using (commercant_id = auth.uid() or public.is_admin())
  with check (
    (commercant_id = auth.uid() or public.is_admin())
    and (
      produit_id is null
      or exists (
        select 1 from public.stocks s
        where s.id = produit_id and s.commercant_id = vente_lignes.commercant_id
      )
    )
  );

create policy "vente_lignes_delete"
  on public.vente_lignes for delete
  using (commercant_id = auth.uid() or public.is_admin());

-- RLS filtre les lignes, mais Postgres exige aussi un GRANT (voir
-- 20260817201100_grant_authenticated_table_access.sql). Pas d'accès anon.
revoke all on public.vente_lignes from anon;
grant select, insert, update, delete on public.vente_lignes to authenticated;

-- Rétro-remplissage : chaque vente existante devient une ligne.
insert into public.vente_lignes
  (vente_id, commercant_id, produit_id, description, quantite, prix_unitaire, created_at)
select
  v.id, v.commercant_id, v.produit_id, v.description,
  case when v.quantite > 0 then v.quantite else 1 end,
  v.prix_unitaire, v.created_at
from public.ventes v;
