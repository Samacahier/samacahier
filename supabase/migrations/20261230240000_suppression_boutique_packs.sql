-- Supprimer une boutique efface ses produits ; désactiver alors ses packs faisait
-- échouer la suppression (le pack renvoie à une boutique qui n'existe déjà plus).
create or replace function public.desactiver_packs_du_produit()
returns trigger language plpgsql security invoker set search_path = public
as $$
begin
  update public.packs p set actif = false
   where p.id in (select pack_id from public.pack_composants where produit_id = old.id)
     and exists (select 1 from public.commercants c where c.id = p.commercant_id);
  return old;
end;
$$;
