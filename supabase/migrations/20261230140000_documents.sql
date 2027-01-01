-- Devis et factures. Les lignes sont recopiées dans le document : il ne change
-- plus quand le produit ou la vente change.
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  commercant_id uuid not null default auth.uid() references public.commercants (id) on delete cascade,
  type text not null check (type in ('devis', 'facture')),
  numero text not null,
  date_emission date not null default current_date,
  client_id uuid references public.clients (id) on delete set null,
  client_nom text not null,
  client_telephone text,
  lignes jsonb not null,
  remise numeric not null default 0 check (remise >= 0),
  total numeric not null check (total >= 0),
  validite_jours integer check (validite_jours > 0),
  observations text,
  vente_id uuid,
  devis_id uuid references public.documents (id) on delete set null,
  annulee boolean not null default false,
  created_at timestamptz not null default now(),
  unique (commercant_id, numero),
  constraint documents_vente_meme_commercant_fkey
    foreign key (vente_id, commercant_id) references public.ventes (id, commercant_id)
    on delete set null (vente_id)
);

-- Une seule facture en cours par vente et par devis.
create unique index documents_facture_par_vente on public.documents (vente_id) where type = 'facture' and not annulee;
create unique index documents_facture_par_devis on public.documents (devis_id) where type = 'facture' and not annulee;
create index documents_commercant_idx on public.documents (commercant_id, created_at desc);

alter table public.documents enable row level security;

create policy "documents_select" on public.documents
  for select to authenticated using (commercant_id = (select auth.uid()));
create policy "documents_insert" on public.documents
  for insert to authenticated with check (commercant_id = (select auth.uid()));
create policy "documents_update" on public.documents
  for update to authenticated
  using (commercant_id = (select auth.uid()))
  with check (commercant_id = (select auth.uid()));
-- Un numéro de facture ne disparaît pas : seuls les devis se suppriment.
create policy "documents_delete" on public.documents
  for delete to authenticated using (commercant_id = (select auth.uid()) and type = 'devis');

revoke all on public.documents from anon, authenticated;
grant select, insert, delete on public.documents to authenticated;
-- Le seul changement possible sur un document émis.
grant update (annulee) on public.documents to authenticated;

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
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text || v_prefixe));
  select coalesce(max(substr(numero, length(v_prefixe) + 1)::integer), 0) + 1 into v_suivant
    from public.documents
   where commercant_id = auth.uid() and numero like v_prefixe || '%';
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
     and not exists (select 1 from public.clients where id = v_client_id and commercant_id = auth.uid()) then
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

-- Facture d'une vente existante ; la redemander redonne la même.
create or replace function public.facturer_vente(p_vente_id uuid, p_devis_id uuid default null)
returns public.documents
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_vente public.ventes;
  v_client public.clients;
  v_devis public.documents;
  v_lignes jsonb;
  v_facture public.documents;
begin
  select * into v_vente from public.ventes where id = p_vente_id and commercant_id = auth.uid() for update;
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
  select * into v_devis from public.documents where id = p_devis_id;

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

-- La vente (stock, caisse, crédit) et la facture sont créées ensemble.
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
   where id = p_devis_id and type = 'devis' and commercant_id = auth.uid();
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

-- Une vente facturée ne change plus tant que la facture n'est pas annulée.
create or replace function public.verrouiller_vente_facturee()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_vente_id uuid;
begin
  if tg_table_name = 'ventes' then
    v_vente_id := old.id;
    -- Suppression du compte : la boutique est déjà partie, tout doit suivre.
    if not exists (select 1 from public.commercants where id = old.commercant_id) then
      return old;
    end if;
  elsif tg_op = 'INSERT' then
    -- Le téléphone renvoie parfois une ligne déjà reçue : elle est ignorée ensuite.
    if exists (select 1 from public.vente_lignes where id = new.id) then
      return new;
    end if;
    v_vente_id := new.vente_id;
  else
    v_vente_id := old.vente_id;
    if not exists (select 1 from public.ventes where id = v_vente_id) then
      return old;
    end if;
  end if;

  if exists (select 1 from public.documents where vente_id = v_vente_id and type = 'facture' and not annulee) then
    raise exception 'Cette vente a une facture : annulez-la d''abord.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger ventes_facturee_suppression before delete on public.ventes
  for each row execute function public.verrouiller_vente_facturee();
create trigger ventes_facturee_modification before update on public.ventes
  for each row
  when ((old.montant_total, old.remise, old.client_id, old.quantite, old.prix_unitaire, old.description, old.statut)
        is distinct from
        (new.montant_total, new.remise, new.client_id, new.quantite, new.prix_unitaire, new.description, new.statut))
  execute function public.verrouiller_vente_facturee();
create trigger vente_lignes_facturee_ajout before insert or delete on public.vente_lignes
  for each row execute function public.verrouiller_vente_facturee();
-- La suppression d'un produit vide seulement produit_id : elle reste possible.
create trigger vente_lignes_facturee_modification before update on public.vente_lignes
  for each row
  when ((old.description, old.quantite, old.prix_unitaire) is distinct from (new.description, new.quantite, new.prix_unitaire))
  execute function public.verrouiller_vente_facturee();

revoke execute on function public.prochain_numero(text) from public, anon;
revoke execute on function public.creer_devis(jsonb, jsonb) from public, anon;
revoke execute on function public.facturer_vente(uuid, uuid) from public, anon;
revoke execute on function public.convertir_devis(uuid, jsonb) from public, anon;
revoke execute on function public.verrouiller_vente_facturee() from public, anon, authenticated;
grant execute on function public.prochain_numero(text) to authenticated;
grant execute on function public.creer_devis(jsonb, jsonb) to authenticated;
grant execute on function public.facturer_vente(uuid, uuid) to authenticated;
grant execute on function public.convertir_devis(uuid, jsonb) to authenticated;
