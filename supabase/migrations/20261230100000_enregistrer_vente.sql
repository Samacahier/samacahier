-- Vente à plusieurs produits sur le site : la vente, ses lignes, le stock, la
-- caisse et la créance changent d'un seul bloc. Aucune table n'est modifiée.
-- security invoker : les RLS du commerçant s'appliquent à chaque écriture.

-- Ce qui est sorti du stock pour une vente. Les ventes de l'ancien formulaire
-- du site n'ont pas de lignes : leur en-tête en tient lieu.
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
      from (select produit_id, sum(quantite) as total from public.vente_lignes
             where vente_id = p_vente.id and produit_id is not null group by produit_id) l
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
      as l(id uuid, produit_id uuid, description text, quantite numeric, prix_unitaire numeric)
  loop
    v_id := null;
    update public.vente_lignes set
        produit_id = v_ligne.produit_id, description = v_ligne.description,
        quantite = v_ligne.quantite, prix_unitaire = v_ligne.prix_unitaire
      where id = v_ligne.id and vente_id = v_vente.id
      returning id into v_id;
    if v_id is null then
      -- clock_timestamp : le reçu garde l'ordre de saisie des lignes.
      insert into public.vente_lignes (vente_id, commercant_id, produit_id, description, quantite, prix_unitaire, created_at)
        values (v_vente.id, v_uid, v_ligne.produit_id, v_ligne.description, v_ligne.quantite, v_ligne.prix_unitaire, clock_timestamp());
    end if;
    -- Le stock peut devenir négatif : une vente n'est pas bloquée.
    if v_ligne.produit_id is not null then
      update public.stocks set quantite = quantite - v_ligne.quantite, updated_at = now()
       where id = v_ligne.produit_id;
    end if;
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

-- La caisse et la créance de la vente partent avec elle (on delete cascade).
create or replace function public.supprimer_vente(p_vente_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_vente public.ventes;
begin
  select * into v_vente from public.ventes where id = p_vente_id and commercant_id = auth.uid() for update;
  if not found then
    raise exception 'Vente introuvable.';
  end if;
  perform public.rendre_stock_vente(v_vente);
  delete from public.ventes where id = p_vente_id;
end;
$$;

revoke execute on function public.rendre_stock_vente(public.ventes) from public, anon;
revoke execute on function public.enregistrer_vente(jsonb, jsonb, uuid) from public, anon;
revoke execute on function public.supprimer_vente(uuid) from public, anon;
grant execute on function public.rendre_stock_vente(public.ventes) to authenticated;
grant execute on function public.enregistrer_vente(jsonb, jsonb, uuid) to authenticated;
grant execute on function public.supprimer_vente(uuid) to authenticated;
