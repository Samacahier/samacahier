-- Prix d'achat (cahier 5.4) : un vendeur sans le droit « stock » ni « rapports »
-- ne lit plus les tables, seulement des vues où ce prix est vide. Retirer la
-- colonne aux comptes connectés casserait l'application téléphone du propriétaire.
alter policy "stocks_select" on public.stocks
  using (commercant_id = (select public.boutique_avec('stock'))
      or commercant_id = (select public.boutique_avec('rapports'))
      or acces_valide(commercant_id));
alter policy "mouvements_stock_select" on public.mouvements_stock
  using (commercant_id = (select public.boutique_avec('stock'))
      or commercant_id = (select public.boutique_avec('rapports'))
      or acces_valide(commercant_id));

-- Ces vues contournent la RLS (elles appartiennent à postgres) : leur clause
-- « where » est la règle d'accès.
create view public.produits_boutique with (security_barrier) as
  select id, commercant_id, nom_article, quantite, unite, seuil_alerte, created_at, updated_at, categorie,
    case when commercant_id = public.boutique_avec('stock') or commercant_id = public.boutique_avec('rapports')
              or acces_valide(commercant_id) then prix_achat end as prix_achat,
    prix_vente, fournisseur_id, code_produit, photo_url, code_barres, quantite_initiale
  from public.stocks
  where commercant_id = public.boutique_avec('vendre') or acces_valide(commercant_id);

create view public.mouvements_boutique with (security_barrier) as
  select id, commercant_id, produit_id, type, quantite,
    case when commercant_id = public.boutique_avec('stock') or commercant_id = public.boutique_avec('rapports')
              or acces_valide(commercant_id) then prix_achat end as prix_achat,
    groupe_id, created_at, fournisseur_id, observation
  from public.mouvements_stock
  where commercant_id = public.boutique_avec('vendre') or acces_valide(commercant_id);

revoke all on public.produits_boutique, public.mouvements_boutique from anon, authenticated;
grant select on public.produits_boutique, public.mouvements_boutique to authenticated;

-- Vente hors stock (cahier 4.6) : refusée tant que le commerçant ne l'autorise pas.
alter table public.commercants alter column vente_hors_stock set default false;
update public.commercants set vente_hors_stock = false;

-- Moyens de paiement (cahier 10.3) : le commerçant ajoute les siens, enregistrés sous leur nom.
alter table public.ventes drop constraint ventes_mode_paiement_check,
  add constraint ventes_mode_paiement_check check (char_length(btrim(mode_paiement)) between 1 and 30);
alter table public.caisse drop constraint caisse_mode_paiement_check,
  add constraint caisse_mode_paiement_check check (char_length(btrim(mode_paiement)) between 1 and 30);
alter table public.commercants drop constraint commercants_moyens_paiement_check,
  add constraint commercants_moyens_paiement_check
    check ('especes' = any (moyens_paiement) and cardinality(moyens_paiement) <= 12);

do $$
declare
  v_source text := pg_get_functiondef('public.encaisser_creance(uuid, numeric, text, date)'::regprocedure);
  v_repere text := 'when ''autre'' then ''Autre''';
begin
  if position(v_repere in v_source) = 0 then
    raise exception 'encaisser_creance a changé : adapter cette migration';
  end if;
  execute replace(v_source, v_repere, v_repere ||
    ' else (select p_mode from public.commercants c where c.id = public.boutique() and p_mode = any (c.moyens_paiement))');
end;
$$;
