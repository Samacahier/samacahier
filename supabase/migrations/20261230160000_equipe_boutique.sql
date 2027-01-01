-- Boutiques à plusieurs : des comptes employés agissent dans la boutique du
-- propriétaire, selon leurs droits. Sans ligne d'équipe, rien ne change : on
-- est propriétaire de sa propre boutique.
create table public.equipe_boutique (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  commercant_id uuid not null references public.commercants (id) on delete cascade,
  nom text not null check (btrim(nom) <> ''),
  telephone text not null,
  -- « vendre » est toujours accordé à un employé actif.
  droits text[] not null default '{}' check (droits <@ array['corriger', 'stock', 'argent', 'rapports']),
  actif boolean not null default true,
  created_at timestamptz not null default now(),
  check (user_id <> commercant_id)
);
create index equipe_boutique_commercant_id_idx on public.equipe_boutique (commercant_id);

alter table public.equipe_boutique enable row level security;
create policy "equipe_boutique_select" on public.equipe_boutique for select
  using (user_id = (select auth.uid()) or commercant_id = (select auth.uid()));
create policy "equipe_boutique_update" on public.equipe_boutique for update
  using (commercant_id = (select auth.uid())) with check (commercant_id = (select auth.uid()));
-- Les comptes se créent et se suppriment côté serveur uniquement.
revoke all on public.equipe_boutique from anon, authenticated;
grant select on public.equipe_boutique to authenticated;
grant update (nom, droits, actif) on public.equipe_boutique to authenticated;

create or replace function public.boutique_avec(p_droit text)
returns uuid language sql stable security definer set search_path = public
as $$
  select case
    when e.user_id is null then auth.uid()
    when e.actif and (p_droit = 'vendre' or p_droit = any(e.droits)) then e.commercant_id
  end
  from (select 1) as x left join public.equipe_boutique e on e.user_id = auth.uid();
$$;

create or replace function public.boutique()
returns uuid language sql stable security definer set search_path = public
as $$ select public.boutique_avec('vendre'); $$;

-- Un employé n'a pas de boutique à lui : son adresse technique le distingue.
do $$
declare
  v_source text := pg_get_functiondef('public.handle_new_user'::regproc);
  v_repere text := 'insert into public.commercants';
begin
  if position(v_repere in v_source) = 0 then
    raise exception 'handle_new_user a changé : adapter cette migration';
  end if;
  execute replace(v_source, v_repere,
    'if new.email like ''%@employe.sama-cahier.com'' then return new; end if;' || chr(10) || '  ' || v_repere);
end;
$$;

-- Règles d'accès par droit.
alter policy "ventes_select" on public.ventes
  using (commercant_id = (select public.boutique_avec('vendre')) or acces_valide(commercant_id));
alter policy "ventes_insert" on public.ventes
  with check (commercant_id = (select public.boutique_avec('corriger')));
alter policy "ventes_update" on public.ventes
  using (commercant_id = (select public.boutique_avec('corriger')))
  with check (commercant_id = (select public.boutique_avec('corriger')));
alter policy "ventes_delete" on public.ventes
  using (commercant_id = (select public.boutique_avec('corriger')));
alter policy "vente_lignes_select" on public.vente_lignes
  using (commercant_id = (select public.boutique_avec('vendre')) or acces_valide(commercant_id));
alter policy "vente_lignes_insert" on public.vente_lignes
  with check (commercant_id = (select public.boutique_avec('corriger')) and (produit_id is null or exists (select 1 from public.stocks s where s.id = vente_lignes.produit_id and s.commercant_id = vente_lignes.commercant_id)));
alter policy "vente_lignes_update" on public.vente_lignes
  using (commercant_id = (select public.boutique_avec('corriger')))
  with check (commercant_id = (select public.boutique_avec('corriger')) and (produit_id is null or exists (select 1 from public.stocks s where s.id = vente_lignes.produit_id and s.commercant_id = vente_lignes.commercant_id)));
alter policy "vente_lignes_delete" on public.vente_lignes
  using (commercant_id = (select public.boutique_avec('corriger')));
alter policy "clients_select" on public.clients
  using (commercant_id = (select public.boutique_avec('vendre')) or acces_valide(commercant_id));
alter policy "clients_insert" on public.clients
  with check (commercant_id = (select public.boutique_avec('vendre')));
alter policy "clients_update" on public.clients
  using (commercant_id = (select public.boutique_avec('vendre')))
  with check (commercant_id = (select public.boutique_avec('vendre')));
alter policy "clients_delete" on public.clients
  using (commercant_id = (select public.boutique_avec('corriger')));
alter policy "creances_select" on public.creances
  using (commercant_id = (select public.boutique_avec('vendre')) or acces_valide(commercant_id));
alter policy "creances_insert" on public.creances
  with check (commercant_id = (select public.boutique_avec('vendre')));
alter policy "creances_update" on public.creances
  using (commercant_id = (select public.boutique_avec('corriger')))
  with check (commercant_id = (select public.boutique_avec('corriger')));
alter policy "creances_delete" on public.creances
  using (commercant_id = (select public.boutique_avec('corriger')));
alter policy "stocks_select" on public.stocks
  using (commercant_id = (select public.boutique_avec('vendre')) or acces_valide(commercant_id));
alter policy "stocks_insert" on public.stocks
  with check (commercant_id = (select public.boutique_avec('stock')));
alter policy "stocks_update" on public.stocks
  using (commercant_id = (select public.boutique_avec('stock')))
  with check (commercant_id = (select public.boutique_avec('stock')));
alter policy "stocks_delete" on public.stocks
  using (commercant_id = (select public.boutique_avec('stock')));
alter policy "fournisseurs_select" on public.fournisseurs
  using (commercant_id = (select public.boutique_avec('vendre')) or acces_valide(commercant_id));
alter policy "fournisseurs_insert" on public.fournisseurs
  with check (commercant_id = (select public.boutique_avec('stock')));
alter policy "fournisseurs_update" on public.fournisseurs
  using (commercant_id = (select public.boutique_avec('stock')))
  with check (commercant_id = (select public.boutique_avec('stock')));
alter policy "fournisseurs_delete" on public.fournisseurs
  using (commercant_id = (select public.boutique_avec('stock')));
alter policy "depenses_select" on public.depenses
  using (commercant_id = (select public.boutique_avec('argent')) or commercant_id = (select public.boutique_avec('rapports')) or acces_valide(commercant_id));
alter policy "depenses_insert" on public.depenses
  with check (commercant_id = (select public.boutique_avec('argent')));
alter policy "depenses_update" on public.depenses
  using (commercant_id = (select public.boutique_avec('argent')))
  with check (commercant_id = (select public.boutique_avec('argent')));
alter policy "depenses_delete" on public.depenses
  using (commercant_id = (select public.boutique_avec('argent')));
alter policy "caisse_select" on public.caisse
  using (commercant_id = (select public.boutique_avec('argent')) or commercant_id = (select public.boutique_avec('rapports')) or (creance_id is not null and commercant_id = (select public.boutique_avec('vendre'))) or acces_valide(commercant_id));
alter policy "caisse_insert" on public.caisse
  with check (commercant_id = (select public.boutique_avec('argent')));
alter policy "caisse_update" on public.caisse
  using (commercant_id = (select public.boutique_avec('argent')))
  with check (commercant_id = (select public.boutique_avec('argent')));
alter policy "caisse_delete" on public.caisse
  using (commercant_id = (select public.boutique_avec('argent')));
alter policy "clotures_select" on public.clotures
  using (commercant_id = (select public.boutique_avec('argent')) or commercant_id = (select public.boutique_avec('rapports')));
alter policy "clotures_insert" on public.clotures
  with check (commercant_id = (select public.boutique_avec('argent')));
alter policy "clotures_update" on public.clotures
  using (commercant_id = (select public.boutique_avec('argent')))
  with check (commercant_id = (select public.boutique_avec('argent')));
alter policy "documents_select" on public.documents
  using (commercant_id = (select public.boutique_avec('vendre')));
alter policy "documents_insert" on public.documents
  with check (commercant_id = (select public.boutique_avec('vendre')));
alter policy "documents_update" on public.documents
  using (commercant_id = (select public.boutique_avec('vendre')))
  with check (commercant_id = (select public.boutique_avec('vendre')));
alter policy "documents_delete" on public.documents
  using (commercant_id = (select public.boutique_avec('vendre')) and type = 'devis');
alter policy "mouvements_stock_select" on public.mouvements_stock
  using (commercant_id = (select public.boutique_avec('vendre')) or acces_valide(commercant_id));
alter policy "mouvements_stock_insert" on public.mouvements_stock
  with check (commercant_id = (select public.boutique_avec('stock')) and exists (select 1 from public.stocks s where s.id = mouvements_stock.produit_id and s.commercant_id = mouvements_stock.commercant_id));
drop policy "packs_proprietaire" on public.packs;
create policy "packs_select" on public.packs for select using (commercant_id = (select public.boutique_avec('vendre')));
create policy "packs_insert" on public.packs for insert with check (commercant_id = (select public.boutique_avec('stock')));
create policy "packs_update" on public.packs for update using (commercant_id = (select public.boutique_avec('stock'))) with check (commercant_id = (select public.boutique_avec('stock')));
create policy "packs_delete" on public.packs for delete using (commercant_id = (select public.boutique_avec('stock')));
drop policy "pack_composants_proprietaire" on public.pack_composants;
create policy "pack_composants_select" on public.pack_composants for select using (commercant_id = (select public.boutique_avec('vendre')));
create policy "pack_composants_insert" on public.pack_composants for insert with check (commercant_id = (select public.boutique_avec('stock')) and exists (select 1 from public.stocks s where s.id = pack_composants.produit_id and s.commercant_id = pack_composants.commercant_id));
create policy "pack_composants_update" on public.pack_composants for update using (commercant_id = (select public.boutique_avec('stock'))) with check (commercant_id = (select public.boutique_avec('stock')) and exists (select 1 from public.stocks s where s.id = pack_composants.produit_id and s.commercant_id = pack_composants.commercant_id));
create policy "pack_composants_delete" on public.pack_composants for delete using (commercant_id = (select public.boutique_avec('stock')));
alter policy "commercants_select" on public.commercants
  using (id = (select public.boutique_avec('vendre')));
alter policy "commercants_insert" on public.commercants
  with check (id = (select auth.uid()) and id = (select public.boutique()));
alter table public.packs alter column commercant_id set default public.boutique();
alter table public.pack_composants alter column commercant_id set default public.boutique();
alter table public.mouvements_stock alter column commercant_id set default public.boutique();
alter table public.clotures alter column commercant_id set default public.boutique();
alter table public.documents alter column commercant_id set default public.boutique();
alter policy "produits_owner_read" on storage.objects using (bucket_id = 'produits' and (storage.foldername(name))[1] = (select public.boutique_avec('vendre'))::text);
alter policy "produits_owner_insert" on storage.objects with check (bucket_id = 'produits' and (storage.foldername(name))[1] = (select public.boutique_avec('stock'))::text);
alter policy "produits_owner_update" on storage.objects using (bucket_id = 'produits' and (storage.foldername(name))[1] = (select public.boutique_avec('stock'))::text);
alter policy "produits_owner_delete" on storage.objects using (bucket_id = 'produits' and (storage.foldername(name))[1] = (select public.boutique_avec('stock'))::text);

-- Les fonctions reprennent la boutique de l'appelant. Celles qui écrivent au-delà
-- des droits d'un vendeur (stock, caisse) passent en definer et contrôlent tout.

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
     where s.id = l.produit_id and s.commercant_id = p_vente.commercant_id;
  elsif p_vente.produit_id is not null then
    update public.stocks
       set quantite = quantite + p_vente.quantite, updated_at = now()
     where id = p_vente.produit_id and commercant_id = p_vente.commercant_id;
  end if;
end;
$$;

create or replace function public.enregistrer_vente(p_vente jsonb, p_lignes jsonb, p_vente_id uuid default null)
returns public.ventes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := public.boutique_avec('vendre');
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
    raise exception 'Vous n''avez pas le droit de vendre.';
  end if;
  if p_vente_id is not null and public.boutique_avec('corriger') is null then
    raise exception 'Vous n''avez pas le droit de modifier une vente.';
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

  if exists (select 1 from jsonb_to_recordset(p_lignes) as l(produit_id uuid)
              where l.produit_id is not null
                and not exists (select 1 from public.stocks s where s.id = l.produit_id and s.commercant_id = v_uid)) then
    raise exception 'Produit introuvable.';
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
       where id = v_ligne.produit_id and commercant_id = v_uid;
    end if;
    update public.stocks s set quantite = s.quantite - c.quantite * v_ligne.quantite, updated_at = now()
      from jsonb_to_recordset(v_composants) as c(produit_id uuid, quantite numeric)
     where s.id = c.produit_id and s.commercant_id = v_uid;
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

create or replace function public.supprimer_vente(p_vente_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vente public.ventes;
begin
  select * into v_vente from public.ventes where id = p_vente_id and commercant_id = public.boutique_avec('corriger') for update;
  if not found then
    raise exception 'Vente introuvable.';
  end if;
  perform public.rendre_stock_vente(v_vente);
  delete from public.ventes where id = p_vente_id;
end;
$$;

create or replace function public.encaisser_creance(
  p_creance_id uuid,
  p_montant numeric,
  p_mode text,
  p_date date default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_creance public.creances;
  v_jour date := coalesce(p_date, current_date);
  v_libelle text := case p_mode
    when 'especes' then 'Espèces' when 'mobile_money' then 'Mobile money'
    when 'virement' then 'Virement' when 'autre' then 'Autre' end;
begin
  if p_montant is null or p_montant <= 0 then
    raise exception 'Le montant doit être supérieur à 0.';
  end if;
  if v_libelle is null then
    raise exception 'Moyen de paiement inconnu.';
  end if;
  if v_jour > current_date then
    raise exception 'La date ne peut pas être dans le futur.';
  end if;

  select * into v_creance from public.creances
   where id = p_creance_id and commercant_id = public.boutique_avec('vendre') for update;
  if not found then
    raise exception 'Crédit introuvable.';
  end if;
  if p_montant > v_creance.montant - v_creance.montant_rembourse then
    raise exception 'Le paiement dépasse ce qui reste à payer.';
  end if;

  update public.creances
     set montant_rembourse = montant_rembourse + p_montant,
         statut = case when montant_rembourse + p_montant >= montant then 'soldee' else statut end
   where id = p_creance_id;

  insert into public.caisse (commercant_id, type_mouvement, type_poche, montant, motif, date_mouvement, creance_id, mode_paiement)
    values (public.boutique(), 'entree', 'caisse', p_montant,
      'Remboursement ' || v_creance.client_nom || ' — ' || v_libelle,
      -- Aujourd'hui : l'heure réelle ; jour passé : ce jour-là.
      case when v_jour = current_date then now() else v_jour::timestamptz end,
      p_creance_id, p_mode);
end;
$$;

create or replace function public.facturer_vente(p_vente_id uuid, p_devis_id uuid default null)
returns public.documents
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vente public.ventes;
  v_client public.clients;
  v_devis public.documents;
  v_lignes jsonb;
  v_facture public.documents;
begin
  select * into v_vente from public.ventes where id = p_vente_id and commercant_id = public.boutique_avec('vendre') for update;
  if not found then
    raise exception 'Vente introuvable.';
  end if;

  select * into v_facture from public.documents
   where vente_id = p_vente_id and type = 'facture' and not annulee;
  if found then
    return v_facture;
  end if;

  select jsonb_agg(jsonb_build_object('produit_id', produit_id, 'description', description,
           'quantite', quantite, 'prix_unitaire', prix_unitaire) order by created_at, id)
    into v_lignes from public.vente_lignes where vente_id = p_vente_id;
  -- Vente de l'ancien formulaire : l'en-tête tient lieu de ligne.
  v_lignes := coalesce(v_lignes, jsonb_build_array(jsonb_build_object('produit_id', v_vente.produit_id,
    'description', v_vente.description, 'quantite', v_vente.quantite, 'prix_unitaire', v_vente.prix_unitaire)));

  select * into v_client from public.clients where id = v_vente.client_id;
  -- Un client saisi sur le devis sans être dans la liste garde son nom.
  select * into v_devis from public.documents where id = p_devis_id and commercant_id = v_vente.commercant_id;

  insert into public.documents (type, numero, client_id, client_nom, client_telephone, lignes, remise, total,
      vente_id, devis_id)
    values ('facture', public.prochain_numero('facture'), v_vente.client_id,
      coalesce(v_client.nom, v_devis.client_nom, 'Client de passage'),
      coalesce(v_client.telephone, v_devis.client_telephone), v_lignes,
      coalesce(v_vente.remise, 0), v_vente.montant_total, v_vente.id, p_devis_id)
    returning * into v_facture;
  return v_facture;
end;
$$;

create or replace function public.prochain_numero(p_type text)
returns text
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_prefixe text := case p_type when 'devis' then 'D' else 'F' end || '-' || to_char(current_date, 'YYYY') || '-';
  v_suivant integer;
begin
  -- Deux documents créés en même temps n'auront pas le même numéro.
  perform pg_advisory_xact_lock(hashtext(public.boutique()::text || v_prefixe));
  select coalesce(max(substr(numero, length(v_prefixe) + 1)::integer), 0) + 1 into v_suivant
    from public.documents
   where commercant_id = public.boutique() and numero like v_prefixe || '%';
  return v_prefixe || lpad(v_suivant::text, 4, '0');
end;
$$;

create or replace function public.creer_devis(p_doc jsonb, p_lignes jsonb)
returns public.documents
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_client_id uuid := nullif(p_doc->>'client_id', '')::uuid;
  v_nom text := btrim(coalesce(p_doc->>'client_nom', ''));
  v_remise numeric := coalesce((p_doc->>'remise')::numeric, 0);
  v_sous_total numeric;
  v_devis public.documents;
begin
  if coalesce(jsonb_array_length(p_lignes), 0) = 0 then
    raise exception 'Ajoutez au moins un produit.';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_lignes) as l(description text, quantite numeric, prix_unitaire numeric)
              where l.quantite is null or l.quantite <= 0 or l.prix_unitaire is null or l.prix_unitaire < 0
                 or btrim(coalesce(l.description, '')) = '') then
    raise exception 'Chaque ligne doit avoir un nom, une quantité et un prix.';
  end if;
  if v_nom = '' then
    raise exception 'Indiquez le nom du client.';
  end if;
  if v_client_id is not null
     and not exists (select 1 from public.clients where id = v_client_id and commercant_id = public.boutique()) then
    raise exception 'Client introuvable.';
  end if;

  select sum(l.quantite * l.prix_unitaire) into v_sous_total
    from jsonb_to_recordset(p_lignes) as l(quantite numeric, prix_unitaire numeric);
  if v_remise < 0 or v_remise > v_sous_total then
    raise exception 'La remise dépasse le sous-total.';
  end if;

  insert into public.documents (type, numero, client_id, client_nom, client_telephone, lignes, remise, total,
      validite_jours, observations)
    values ('devis', public.prochain_numero('devis'), v_client_id, v_nom,
      nullif(btrim(p_doc->>'client_telephone'), ''), p_lignes, v_remise, v_sous_total - v_remise,
      coalesce((p_doc->>'validite_jours')::integer, 15), nullif(btrim(p_doc->>'observations'), ''))
    returning * into v_devis;
  return v_devis;
end;
$$;

create or replace function public.convertir_devis(p_devis_id uuid, p_paiement jsonb)
returns public.documents
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_devis public.documents;
  v_vente public.ventes;
  v_client_id uuid;
begin
  -- Le verrou empêche deux conversions, donc deux ventes, du même devis.
  perform pg_advisory_xact_lock(hashtext(p_devis_id::text));
  select * into v_devis from public.documents
   where id = p_devis_id and type = 'devis' and commercant_id = public.boutique();
  if not found then
    raise exception 'Devis introuvable.';
  end if;
  if exists (select 1 from public.documents where devis_id = p_devis_id and type = 'facture' and not annulee) then
    raise exception 'Ce devis a déjà une facture.';
  end if;
  v_client_id := coalesce(nullif(p_paiement->>'client_id', '')::uuid, v_devis.client_id);

  v_vente := public.enregistrer_vente(
    jsonb_build_object('client_id', v_client_id, 'remise', v_devis.remise,
      'statut', p_paiement->>'statut', 'mode_paiement', p_paiement->>'mode_paiement',
      'montant_encaisse', p_paiement->>'montant_encaisse'),
    -- Un produit supprimé depuis le devis reste vendu, sans mouvement de stock.
    (select jsonb_agg(case when s.id is null then l.ligne - 'produit_id' else l.ligne end order by l.rang)
       from jsonb_array_elements(v_devis.lignes) with ordinality as l(ligne, rang)
       left join public.stocks s on s.id = nullif(l.ligne->>'produit_id', '')::uuid));

  return public.facturer_vente(v_vente.id, p_devis_id);
end;
$$;

create or replace function public.mouvementer_stock(
  p_produit_id uuid,
  p_type text,
  p_quantite integer,
  p_prix_achat numeric default null,
  p_fournisseur_id uuid default null,
  p_observation text default null
)
returns numeric
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := public.boutique();
  v_actuel numeric;
  v_delta numeric;
  v_prix numeric := case when p_type = 'reception' and p_prix_achat > 0 then p_prix_achat end;
begin
  if p_type not in ('reception', 'casse', 'perte', 'comptage') then
    raise exception 'Mouvement inconnu.';
  end if;
  if p_quantite is null or p_quantite < 0 or (p_type <> 'comptage' and p_quantite = 0) then
    raise exception 'La quantité doit être un nombre entier supérieur à 0.';
  end if;

  select quantite into v_actuel from public.stocks
   where id = p_produit_id and commercant_id = v_uid for update;
  if not found then
    raise exception 'Produit introuvable.';
  end if;
  if p_fournisseur_id is not null and not exists (
    select 1 from public.fournisseurs where id = p_fournisseur_id and commercant_id = v_uid) then
    raise exception 'Fournisseur introuvable.';
  end if;

  v_delta := case p_type
    when 'reception' then p_quantite
    when 'comptage' then p_quantite - v_actuel
    else -p_quantite end;
  if v_delta = 0 then
    raise exception 'C’est déjà la quantité en stock.';
  end if;

  update public.stocks
     set quantite = quantite + v_delta, prix_achat = coalesce(v_prix, prix_achat), updated_at = now()
   where id = p_produit_id;

  insert into public.mouvements_stock
      (commercant_id, produit_id, type, quantite, prix_achat, fournisseur_id, observation, created_at)
    values (v_uid, p_produit_id, p_type, v_delta, v_prix,
      case when p_type = 'reception' then p_fournisseur_id end,
      nullif(btrim(p_observation), ''), clock_timestamp());

  return v_actuel + v_delta;
end;
$$;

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
  if public.boutique() is null then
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
     where id = p_pack_id and commercant_id = public.boutique() returning * into v_pack;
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

revoke execute on function public.rendre_stock_vente(public.ventes) from public, anon, authenticated;

create or replace function public.proteger_annulation_facture()
returns trigger language plpgsql security invoker set search_path = public
as $$
begin
  if new.annulee is distinct from old.annulee and public.boutique_avec('corriger') is null then
    raise exception 'Vous n''avez pas le droit d''annuler une facture.';
  end if;
  return new;
end;
$$;
create trigger documents_annulation before update on public.documents
  for each row execute function public.proteger_annulation_facture();

-- Journal de la boutique : qui a fait quoi. Écrit par la base, lu par le propriétaire.
create table public.journal_boutique (
  id bigint generated always as identity primary key,
  commercant_id uuid not null references public.commercants (id) on delete cascade,
  auteur_id uuid,
  action text not null,
  detail text not null,
  created_at timestamptz not null default now()
);
create index journal_boutique_commercant_idx on public.journal_boutique (commercant_id, created_at desc);
alter table public.journal_boutique enable row level security;
create policy "journal_boutique_select" on public.journal_boutique for select
  using (commercant_id = (select auth.uid()));
revoke all on public.journal_boutique from anon, authenticated;
grant select on public.journal_boutique to authenticated;

create or replace function public.journaliser_boutique()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  v_shop uuid := (r->>'commercant_id')::uuid;
  v_action text;
  v_detail text;
begin
  -- Sans auteur (maintenance), ou pendant la suppression du compte : rien à noter.
  if auth.uid() is null or not exists (select 1 from public.commercants where id = v_shop) then
    return null;
  end if;

  if tg_table_name = 'ventes' then
    if tg_op = 'UPDATE' and (to_jsonb(old) - 'code_vente') = (to_jsonb(new) - 'code_vente') then
      return null;
    end if;
    v_action := case tg_op when 'INSERT' then 'Vente' when 'UPDATE' then 'Vente modifiée' else 'Vente supprimée' end;
    v_detail := concat_ws(' · ', r->>'code_vente', r->>'description', trim_scale((r->>'montant_total')::numeric) || ' FCFA');
  elsif tg_table_name = 'depenses' then
    v_action := case tg_op when 'INSERT' then 'Dépense' when 'UPDATE' then 'Dépense modifiée' else 'Dépense supprimée' end;
    v_detail := concat_ws(' · ', r->>'libelle', trim_scale((r->>'montant')::numeric) || ' FCFA');
  elsif tg_table_name = 'caisse' then
    -- Ventes et dépenses sont déjà notées.
    if r->>'vente_id' is not null or r->>'depense_id' is not null then
      return null;
    end if;
    v_action := case tg_op when 'DELETE' then 'Mouvement d''argent supprimé' else
      case r->>'type_mouvement' when 'entree' then 'Argent entré' else 'Argent sorti' end end;
    v_detail := concat_ws(' · ', r->>'motif', trim_scale((r->>'montant')::numeric) || ' FCFA');
  elsif tg_table_name = 'mouvements_stock' then
    v_action := case r->>'type' when 'reception' then 'Réapprovisionnement' else 'Correction du stock' end;
    v_detail := concat_ws(' · ', (select nom_article from public.stocks where id = (r->>'produit_id')::uuid),
      case when (r->>'quantite')::numeric > 0 then '+' else '' end || trim_scale((r->>'quantite')::numeric));
  else
    if not (r->>'annulee')::boolean then
      return null;
    end if;
    v_action := 'Facture annulée';
    v_detail := r->>'numero';
  end if;

  insert into public.journal_boutique (commercant_id, auteur_id, action, detail)
    values (v_shop, auth.uid(), v_action, coalesce(v_detail, ''));
  return null;
end;
$$;
revoke execute on function public.journaliser_boutique() from public, anon, authenticated;

create trigger ventes_journal after insert or update or delete on public.ventes
  for each row execute function public.journaliser_boutique();
create trigger depenses_journal after insert or update or delete on public.depenses
  for each row execute function public.journaliser_boutique();
create trigger caisse_journal after insert or delete on public.caisse
  for each row execute function public.journaliser_boutique();
create trigger mouvements_stock_journal after insert on public.mouvements_stock
  for each row execute function public.journaliser_boutique();
create trigger documents_journal after update on public.documents
  for each row execute function public.journaliser_boutique();

-- Les opérations d'avant l'équipe sont celles du propriétaire.
insert into public.journal_boutique (commercant_id, auteur_id, action, detail, created_at)
select commercant_id, commercant_id, 'Vente',
       concat_ws(' · ', code_vente, description, trim_scale(montant_total) || ' FCFA'), created_at
  from public.ventes
union all
select commercant_id, commercant_id, 'Dépense', concat_ws(' · ', libelle, trim_scale(montant) || ' FCFA'), created_at
  from public.depenses;
