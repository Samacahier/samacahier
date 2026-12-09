-- Performance RLS : auth.uid() doit être écrit (select auth.uid()) pour être
-- évalué une seule fois par requête et non une fois par ligne (même règle que
-- la migration 20261108150000). Les policies de vente_lignes (déjà en
-- production) et d'operations_appliquees étaient restées à l'ancienne forme.
-- Même logique d'accès, seule l'écriture change.
alter policy "vente_lignes_select" on public.vente_lignes
  using (commercant_id = (select auth.uid()) or public.is_admin());

alter policy "vente_lignes_update" on public.vente_lignes
  using (commercant_id = (select auth.uid()) or public.is_admin())
  with check (
    (commercant_id = (select auth.uid()) or public.is_admin())
    and (
      produit_id is null
      or exists (
        select 1 from public.stocks s
        where s.id = produit_id and s.commercant_id = vente_lignes.commercant_id
      )
    )
  );

alter policy "vente_lignes_delete" on public.vente_lignes
  using (commercant_id = (select auth.uid()) or public.is_admin());

alter policy "operations_appliquees_select" on public.operations_appliquees
  using (commercant_id = (select auth.uid()));
