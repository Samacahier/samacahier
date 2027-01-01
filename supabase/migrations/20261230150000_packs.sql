-- Packs : une offre de plusieurs produits vendue à son prix. La vente garde une
-- seule ligne au nom du pack, avec la composition du moment ; c'est elle qui
-- sort et rend le stock.
create table public.packs (
  id uuid primary key default gen_random_uuid(),
  commercant_id uuid not null default auth.uid() references public.commercants (id) on delete cascade,
  nom text not null check (btrim(nom) <> ''),
  prix numeric not null check (prix >= 0),
  actif boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, commercant_id)
);
create index packs_commercant_id_idx on public.packs (commercant_id);

create table public.pack_composants (
  pack_id uuid not null,
  commercant_id uuid not null default auth.uid(),
  produit_id uuid not null references public.stocks (id) on delete cascade,
  quantite numeric not null check (quantite > 0),
  primary key (pack_id, produit_id),
  foreign key (pack_id, commercant_id) references public.packs (id, commercant_id) on delete cascade
);
create index pack_composants_produit_id_idx on public.pack_composants (produit_id);

alter table public.packs enable row level security;
alter table public.pack_composants enable row level security;

create policy "packs_proprietaire" on public.packs for all
  using (commercant_id = (select auth.uid())) with check (commercant_id = (select auth.uid()));
create policy "pack_composants_proprietaire" on public.pack_composants for all
  using (commercant_id = (select auth.uid()))
  with check (
    commercant_id = (select auth.uid())
    and exists (select 1 from public.stocks s where s.id = produit_id and s.commercant_id = (select auth.uid()))
  );

revoke all on public.packs, public.pack_composants from anon;
grant select, insert, update, delete on public.packs, public.pack_composants to authenticated;

alter table public.vente_lignes
  add column pack_id uuid references public.packs (id) on delete set null,
  add column composants jsonb;

-- Un produit supprimé casse les packs qui le contiennent : ils sont désactivés.
create or replace function public.desactiver_packs_du_produit()
returns trigger language plpgsql security invoker set search_path = public
as $$
begin
  update public.packs set actif = false
   where id in (select pack_id from public.pack_composants where produit_id = old.id);
  return old;
end;
$$;
create trigger stocks_desactive_packs before delete on public.stocks
  for each row execute function public.desactiver_packs_du_produit();

create or replace function public.verifier_pack_complet()
returns trigger language plpgsql security invoker set search_path = public
as $$
begin
  if new.actif and not old.actif
     and (select count(*) from public.pack_composants where pack_id = new.id) < 2 then
    raise exception 'Ce pack a perdu un produit : modifiez sa composition avant de l''activer.';
  end if;
  return new;
end;
$$;
create trigger packs_complet before update of actif on public.packs
  for each row execute function public.verifier_pack_complet();

create or replace function public.enregistrer_pack(p_pack jsonb, p_composants jsonb, p_pack_id uuid default null)
returns public.packs
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_pack public.packs;
  v_nom text := btrim(coalesce(p_pack->>'nom', ''));
  v_prix numeric := (p_pack->>'prix')::numeric;
begin
  if auth.uid() is null then
    raise exception 'Non authentifié.';
  end if;
  if v_nom = '' then
    raise exception 'Donnez un nom au pack.';
  end if;
  if v_prix is null or v_prix <= 0 then
    raise exception 'Indiquez le prix du pack.';
  end if;
  if (select count(distinct c.produit_id) from jsonb_to_recordset(p_composants) as c(produit_id uuid)) < 2 then
    raise exception 'Un pack contient au moins deux produits.';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_composants) as c(quantite numeric)
              where c.quantite is null or c.quantite <= 0) then
    raise exception 'La quantité doit être supérieure à 0.';
  end if;

  if p_pack_id is null then
    insert into public.packs (nom, prix) values (v_nom, v_prix) returning * into v_pack;
  else
    update public.packs set nom = v_nom, prix = v_prix
     where id = p_pack_id and commercant_id = auth.uid() returning * into v_pack;
    if not found then
      raise exception 'Pack introuvable.';
    end if;
    delete from public.pack_composants where pack_id = v_pack.id;
  end if;

  insert into public.pack_composants (pack_id, produit_id, quantite)
  select v_pack.id, c.produit_id, sum(c.quantite)
    from jsonb_to_recordset(p_composants) as c(produit_id uuid, quantite numeric)
   group by c.produit_id;

  return v_pack;
end;
$$;

revoke execute on function public.enregistrer_pack(jsonb, jsonb, uuid) from public, anon;
grant execute on function public.enregistrer_pack(jsonb, jsonb, uuid) to authenticated;

create or replace function public.rendre_stock_vente(p_vente public.ventes)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if exists (select 1 from public.vente_lignes where vente_id = p_vente.id) then
    update public.stocks s
       set quantite = s.quantite + l.total, updated_at = now()
      from (select produit_id, sum(quantite) as total from (
              select produit_id, quantite from public.vente_lignes
               where vente_id = p_vente.id and produit_id is not null
              union all
              select c.produit_id, c.quantite * v.quantite
                from public.vente_lignes v,
                     jsonb_to_recordset(v.composants) as c(produit_id uuid, quantite numeric)
               where v.vente_id = p_vente.id
            ) sorties group by produit_id) l
     where s.id = l.produit_id;
  elsif p_vente.produit_id is not null then
    update public.stocks
       set quantite = quantite + p_vente.quantite, updated_at = now()
     where id = p_vente.produit_id;
  end if;
end;
$$;

create or replace function public.enregistrer_vente(p_vente jsonb, p_lignes jsonb, p_vente_id uuid default null)
returns public.ventes
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_avant public.ventes;
  v_vente public.ventes;
  v_creance public.creances;
  v_client public.clients;
  v_statut text := coalesce(p_vente->>'statut', 'paye');
  v_client_id uuid := nullif(p_vente->>'client_id', '')::uuid;
  v_remise numeric := coalesce((p_vente->>'remise')::numeric, 0);
  v_date date := coalesce((p_vente->>'date_vente')::date, current_date);
  v_sous_total numeric;
  v_total numeric;
  v_encaisse numeric;
  v_rembourse numeric := 0;
  v_description text;
  v_quantite numeric := 1;
  v_prix numeric;
  v_produit uuid;
  v_id uuid;
  v_ligne record;
  v_composants jsonb;
  v_pack uuid;
  v_actif boolean;
begin
  if v_uid is null then
    raise exception 'Non authentifié.';
  end if;
  if coalesce(jsonb_array_length(p_lignes), 0) = 0 then
    raise exception 'Ajoutez au moins un produit.';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_lignes) as l(quantite numeric)
              where l.quantite is null or l.quantite <= 0) then
    raise exception 'La quantité doit être supérieure à 0.';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_lignes) as l(prix_unitaire numeric, description text)
              where l.prix_unitaire is null or l.prix_unitaire < 0 or btrim(coalesce(l.description, '')) = '') then
    raise exception 'Chaque ligne doit avoir un nom et un prix.';
  end if;

  select sum(l.quantite * l.prix_unitaire) into v_sous_total
    from jsonb_to_recordset(p_lignes) as l(quantite numeric, prix_unitaire numeric);
  if v_remise < 0 or v_remise > v_sous_total then
    raise exception 'La remise dépasse le sous-total.';
  end if;
  v_total := v_sous_total - v_remise;

  if v_statut in ('credit', 'impaye') and v_client_id is null then
    raise exception 'Choisissez un client pour une vente à crédit ou impayée.';
  end if;
  if v_client_id is not null then
    select * into v_client from public.clients where id = v_client_id and commercant_id = v_uid;
    if not found then
      raise exception 'Client introuvable.';
    end if;
  end if;

  v_encaisse := case v_statut
    when 'paye' then v_total
    when 'credit' then least(greatest(coalesce((p_vente->>'montant_encaisse')::numeric, 0), 0), v_total)
    else 0 end;

  if p_vente_id is not null then
    select * into v_avant from public.ventes where id = p_vente_id and commercant_id = v_uid for update;
    if not found then
      raise exception 'Vente introuvable.';
    end if;
    select * into v_creance from public.creances where vente_id = p_vente_id;
    if v_creance.id is not null and v_avant.statut in ('credit', 'impaye') then
      v_rembourse := greatest(v_creance.montant_rembourse - coalesce(v_avant.montant_encaisse, 0), 0);
    end if;
    -- Ces remboursements ont déjà leur entrée de caisse : changer de client ou
    -- de statut les compterait deux fois ou les ferait disparaître.
    if v_rembourse > 0 then
      if v_client_id is distinct from v_avant.client_id or v_statut <> v_avant.statut then
        raise exception 'Cette vente a déjà des remboursements : gardez le même client et le même statut.';
      end if;
      if v_total < v_encaisse + v_rembourse then
        raise exception 'Le total ne peut pas être inférieur à ce que le client a déjà payé.';
      end if;
    end if;
  end if;

  -- Même résumé que l'application mobile (resumeVente).
  if jsonb_array_length(p_lignes) = 1 then
    select l.description, l.quantite, l.prix_unitaire, l.produit_id
      into v_description, v_quantite, v_prix, v_produit
      from jsonb_to_recordset(p_lignes) as l(description text, quantite numeric, prix_unitaire numeric, produit_id uuid);
  else
    select string_agg(l.description || case when l.quantite > 1 then ' ×' || trim_scale(l.quantite) else '' end,
                      ', ' order by l.rang)
      into v_description
      from rows from (jsonb_to_recordset(p_lignes) as (description text, quantite numeric))
           with ordinality as l(description, quantite, rang);
    v_prix := v_total;
  end if;

  if p_vente_id is null then
    insert into public.ventes (commercant_id, description, quantite, prix_unitaire, produit_id, client_id,
        remise, montant_total, statut, montant_encaisse, mode_paiement, date_vente)
      values (v_uid, v_description, v_quantite, v_prix, v_produit, v_client_id,
        v_remise, v_total, v_statut, v_encaisse, coalesce(p_vente->>'mode_paiement', 'especes'), v_date)
      returning * into v_vente;
  else
    perform public.rendre_stock_vente(v_avant);
    update public.ventes set
        description = v_description, quantite = v_quantite, prix_unitaire = v_prix, produit_id = v_produit,
        client_id = v_client_id, remise = v_remise, montant_total = v_total, statut = v_statut,
        montant_encaisse = v_encaisse, mode_paiement = coalesce(p_vente->>'mode_paiement', 'especes'),
        date_vente = v_date
      where id = p_vente_id
      returning * into v_vente;
  end if;

  -- Les lignes conservées gardent leur identifiant : le téléphone, qui les a
  -- déjà copiées, ne les compte pas deux fois.
  delete from public.vente_lignes
   where vente_id = v_vente.id
     and id not in (select l.id from jsonb_to_recordset(p_lignes) as l(id uuid) where l.id is not null);

  for v_ligne in
    select * from jsonb_to_recordset(p_lignes)
      as l(id uuid, produit_id uuid, description text, quantite numeric, prix_unitaire numeric, pack_id uuid)
  loop
    -- La composition d'une ligne déjà enregistrée ne change plus, même si le
    -- pack est modifié ou supprimé ensuite.
    v_composants := null;
    v_pack := null;
    select composants, pack_id into v_composants, v_pack
      from public.vente_lignes where id = v_ligne.id and vente_id = v_vente.id;
    if not found and v_ligne.pack_id is not null then
      select actif into v_actif from public.packs where id = v_ligne.pack_id and commercant_id = v_uid;
      if not found then
        raise exception 'Ce pack n''existe plus : retirez-le du panier.';
      end if;
      if not v_actif then
        raise exception 'Ce pack est désactivé.';
      end if;
      v_pack := v_ligne.pack_id;
      select jsonb_agg(jsonb_build_object('produit_id', c.produit_id, 'nom', s.nom_article, 'quantite', c.quantite))
        into v_composants
        from public.pack_composants c join public.stocks s on s.id = c.produit_id
       where c.pack_id = v_pack;
    end if;
    if v_composants is not null then
      v_ligne.produit_id := null;
    end if;
    v_id := null;
    update public.vente_lignes set
        produit_id = v_ligne.produit_id, description = v_ligne.description,
        quantite = v_ligne.quantite, prix_unitaire = v_ligne.prix_unitaire
      where id = v_ligne.id and vente_id = v_vente.id
      returning id into v_id;
    if v_id is null then
      -- clock_timestamp : le reçu garde l'ordre de saisie des lignes.
      insert into public.vente_lignes (vente_id, commercant_id, produit_id, description, quantite, prix_unitaire, pack_id, composants, created_at)
        values (v_vente.id, v_uid, v_ligne.produit_id, v_ligne.description, v_ligne.quantite, v_ligne.prix_unitaire, v_pack, v_composants, clock_timestamp());
    end if;
    -- Le stock peut devenir négatif : une vente n'est pas bloquée.
    if v_ligne.produit_id is not null then
      update public.stocks set quantite = quantite - v_ligne.quantite, updated_at = now()
       where id = v_ligne.produit_id;
    end if;
    update public.stocks s set quantite = s.quantite - c.quantite * v_ligne.quantite, updated_at = now()
      from jsonb_to_recordset(v_composants) as c(produit_id uuid, quantite numeric)
     where s.id = c.produit_id;
  end loop;

  -- v_creance n'est lue qu'à la modification.
  if v_statut in ('credit', 'impaye') then
    insert into public.creances (commercant_id, client_id, client_nom, client_telephone, montant,
        montant_rembourse, statut, vente_id)
      values (v_uid, v_client_id, v_client.nom, v_client.telephone, v_total, v_encaisse + v_rembourse,
        case when v_encaisse + v_rembourse >= v_total then 'soldee' else 'en_cours' end, v_vente.id)
      on conflict (vente_id) do update set
        client_id = excluded.client_id, client_nom = excluded.client_nom,
        client_telephone = excluded.client_telephone, montant = excluded.montant,
        montant_rembourse = excluded.montant_rembourse,
        statut = case when excluded.statut = 'en_cours' and creances.statut = 'en_retard'
                      then 'en_retard' else excluded.statut end;
  elsif v_creance.id is not null then
    update public.creances set statut = 'soldee' where id = v_creance.id;
  end if;

  if v_encaisse > 0 then
    insert into public.caisse (commercant_id, type_mouvement, type_poche, montant, motif, date_mouvement, vente_id)
      values (v_uid, 'entree', 'caisse', v_encaisse, 'Vente — ' || v_description, v_date, v_vente.id)
      on conflict (vente_id) do update set
        montant = excluded.montant, motif = excluded.motif,
        -- L'heure d'une vente faite au téléphone reste, tant que le jour ne change pas.
        date_mouvement = case when caisse.date_mouvement::date = excluded.date_mouvement::date
                              then caisse.date_mouvement else excluded.date_mouvement end;
  else
    delete from public.caisse where vente_id = v_vente.id;
  end if;

  return v_vente;
end;
$$;
