-- Marge au prix d'achat du jour de la vente. À part de « ventes » et « vente_lignes » :
-- un vendeur lit ces tables, mais ne doit pas voir les prix d'achat.
create table public.couts_ventes (
  id uuid primary key default gen_random_uuid(),
  commercant_id uuid not null references public.commercants (id) on delete cascade,
  vente_id uuid unique references public.ventes (id) on delete cascade,
  vente_ligne_id uuid unique references public.vente_lignes (id) on delete cascade,
  cout_unitaire numeric not null,
  check (num_nonnulls(vente_id, vente_ligne_id) = 1)
);
create index on public.couts_ventes (commercant_id);

alter table public.couts_ventes enable row level security;
create policy couts_ventes_select on public.couts_ventes for select to authenticated
  using (commercant_id = (select public.boutique_avec('rapports')));
revoke all on public.couts_ventes from anon, authenticated;
grant select on public.couts_ventes to authenticated;

-- Inconnu (null) dès qu'un des produits n'a pas de prix d'achat.
create or replace function public.cout_revient(p_commercant uuid, p_produit uuid, p_composants jsonb)
returns numeric language sql stable security definer set search_path = public
as $$
  select case
    when p_composants is null then
      (select nullif(s.prix_achat, 0) from public.stocks s where s.id = p_produit and s.commercant_id = p_commercant)
    else
      (select case when bool_and(coalesce(s.prix_achat, 0) > 0) then sum(s.prix_achat * (c ->> 'quantite')::numeric) end
         from jsonb_array_elements(p_composants) c
         left join public.stocks s on s.id = (c ->> 'produit_id')::uuid and s.commercant_id = p_commercant)
  end
$$;
revoke all on function public.cout_revient(uuid, uuid, jsonb) from public, anon, authenticated;

create or replace function public.noter_cout_ligne()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_cout numeric := public.cout_revient(new.commercant_id, new.produit_id, new.composants);
begin
  if v_cout is not null then
    insert into public.couts_ventes (commercant_id, vente_ligne_id, cout_unitaire) values (new.commercant_id, new.id, v_cout);
  end if;
  return null;
end;
$$;
create trigger vente_lignes_cout after insert on public.vente_lignes
  for each row execute function public.noter_cout_ligne();

-- Une vente sans lignes (ancien formulaire) porte elle-même son produit.
create or replace function public.noter_cout_vente()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_cout numeric := public.cout_revient(new.commercant_id, new.produit_id, null);
begin
  if v_cout is not null then
    insert into public.couts_ventes (commercant_id, vente_id, cout_unitaire) values (new.commercant_id, new.id, v_cout);
  end if;
  return null;
end;
$$;
create trigger ventes_cout after insert on public.ventes
  for each row execute function public.noter_cout_vente();

-- Les ventes passées gardent le prix connu aujourd'hui, le seul disponible.
insert into public.couts_ventes (commercant_id, vente_ligne_id, cout_unitaire)
  select commercant_id, id, public.cout_revient(commercant_id, produit_id, composants)
    from public.vente_lignes where public.cout_revient(commercant_id, produit_id, composants) is not null;
insert into public.couts_ventes (commercant_id, vente_id, cout_unitaire)
  select commercant_id, id, public.cout_revient(commercant_id, produit_id, null)
    from public.ventes where public.cout_revient(commercant_id, produit_id, null) is not null;
