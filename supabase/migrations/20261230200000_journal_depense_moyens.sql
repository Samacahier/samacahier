-- Quantité à la création d'un produit, pour son historique. Inconnue pour les
-- produits existants.
alter table public.stocks add column quantite_initiale numeric;

create function public.noter_quantite_initiale()
returns trigger language plpgsql set search_path = public
as $$
begin
  new.quantite_initiale := new.quantite;
  return new;
end;
$$;
create trigger stocks_quantite_initiale before insert on public.stocks
  for each row execute function public.noter_quantite_initiale();

-- Journal : crédits corrigés ou supprimés, prix changés, produits supprimés.
create function public.journaliser_corrections()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  a jsonb := to_jsonb(old);
  v_shop uuid := (r->>'commercant_id')::uuid;
  v_action text;
  v_detail text;
begin
  if auth.uid() is null or not exists (select 1 from public.commercants where id = v_shop) then
    return null;
  end if;

  if tg_table_name = 'creances' then
    v_action := case tg_op when 'DELETE' then 'Crédit supprimé' else 'Crédit modifié' end;
    v_detail := concat_ws(' · ', r->>'client_nom',
      case when tg_op = 'UPDATE' and a->>'montant' <> r->>'montant'
        then trim_scale((a->>'montant')::numeric) || ' → ' else '' end || trim_scale((r->>'montant')::numeric) || ' FCFA');
  elsif tg_op = 'DELETE' then
    v_action := 'Produit supprimé';
    v_detail := r->>'nom_article';
  else
    v_action := 'Prix modifié';
    v_detail := concat_ws(' · ', r->>'nom_article',
      case when a->>'prix_vente' is distinct from r->>'prix_vente'
        then 'vente ' || coalesce(trim_scale((a->>'prix_vente')::numeric)::text, '—') || ' → ' || coalesce(trim_scale((r->>'prix_vente')::numeric)::text, '—') end,
      case when a->>'prix_achat' is distinct from r->>'prix_achat'
        then 'achat ' || coalesce(trim_scale((a->>'prix_achat')::numeric)::text, '—') || ' → ' || coalesce(trim_scale((r->>'prix_achat')::numeric)::text, '—') end);
  end if;

  insert into public.journal_boutique (commercant_id, auteur_id, action, detail)
    values (v_shop, auth.uid(), v_action, coalesce(v_detail, ''));
  return null;
end;
$$;
revoke execute on function public.journaliser_corrections() from public, anon, authenticated;

-- « authenticated » : seules les écritures directes, pas celles que font les
-- fonctions de vente et d'encaissement (déjà notées).
create trigger creances_journal_modification after update on public.creances
  for each row when (current_user = 'authenticated'
    and (old.montant, old.client_nom, old.date_echeance) is distinct from (new.montant, new.client_nom, new.date_echeance))
  execute function public.journaliser_corrections();
create trigger creances_journal_suppression after delete on public.creances
  for each row when (current_user = 'authenticated') execute function public.journaliser_corrections();
create trigger stocks_journal_prix after update on public.stocks
  for each row when ((old.prix_vente, old.prix_achat) is distinct from (new.prix_vente, new.prix_achat))
  execute function public.journaliser_corrections();
create trigger stocks_journal_suppression after delete on public.stocks
  for each row execute function public.journaliser_corrections();

-- La dépense et sa sortie de caisse s'enregistrent ensemble ou pas du tout.
-- Réservé au site : le téléphone envoie les deux lignes lui-même.
create function public.enregistrer_depense(p_depense jsonb, p_id uuid default null)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_shop uuid := public.boutique_avec('argent');
  d public.depenses;
begin
  if v_shop is null then
    raise exception 'Vous n''avez pas le droit de gérer les dépenses.';
  end if;
  d := jsonb_populate_record(null::public.depenses, p_depense);

  if p_id is null then
    insert into public.depenses (commercant_id, libelle, categorie, montant, date_depense, source, mode_paiement, fournisseur_id)
      values (v_shop, d.libelle, d.categorie, d.montant, coalesce(d.date_depense, current_date),
        coalesce(d.source, 'caisse'), d.mode_paiement, d.fournisseur_id)
      returning * into d;
  else
    update public.depenses set
        libelle = d.libelle, categorie = d.categorie, montant = d.montant,
        date_depense = coalesce(d.date_depense, date_depense), source = coalesce(d.source, source),
        mode_paiement = d.mode_paiement, fournisseur_id = d.fournisseur_id
      where id = p_id and commercant_id = v_shop
      returning * into d;
    if not found then
      raise exception 'Dépense introuvable.';
    end if;
  end if;

  update public.caisse set type_poche = d.source, montant = d.montant, motif = 'Dépense — ' || d.libelle,
      date_mouvement = d.date_depense
    where depense_id = d.id;
  if not found then
    insert into public.caisse (commercant_id, type_mouvement, type_poche, montant, motif, date_mouvement, depense_id)
      values (v_shop, 'sortie', d.source, d.montant, 'Dépense — ' || d.libelle, d.date_depense, d.id);
  end if;
end;
$$;
revoke execute on function public.enregistrer_depense(jsonb, uuid) from public, anon;
grant execute on function public.enregistrer_depense(jsonb, uuid) to authenticated;

-- Chèque, et choix par le commerçant des moyens qu'il utilise.
alter table public.ventes drop constraint ventes_mode_paiement_check,
  add constraint ventes_mode_paiement_check check (mode_paiement in ('especes', 'mobile_money', 'virement', 'cheque', 'autre'));
alter table public.caisse drop constraint caisse_mode_paiement_check,
  add constraint caisse_mode_paiement_check check (mode_paiement in ('especes', 'mobile_money', 'virement', 'cheque', 'autre'));

do $$
declare
  v_source text := pg_get_functiondef('public.encaisser_creance(uuid, numeric, text, date)'::regprocedure);
  v_repere text := 'when ''virement'' then ''Virement''';
begin
  if position(v_repere in v_source) = 0 then
    raise exception 'encaisser_creance a changé : adapter cette migration';
  end if;
  execute replace(v_source, v_repere, v_repere || ' when ''cheque'' then ''Chèque''');
end;
$$;

alter table public.commercants
  add column moyens_paiement text[] not null default '{especes,mobile_money,virement,autre}'
    check (moyens_paiement <@ array['especes', 'mobile_money', 'virement', 'cheque', 'autre'] and 'especes' = any (moyens_paiement));
