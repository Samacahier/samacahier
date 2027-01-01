-- Réapprovisionnement et pertes depuis le site : stock et historique changent
-- d'un seul bloc. Les deux colonnes ajoutées sont facultatives : le mobile,
-- qui ne les envoie pas, continue de fonctionner.
alter table public.mouvements_stock
  add column fournisseur_id uuid references public.fournisseurs (id) on delete set null,
  add column observation text,
  -- Un recomptage d'un stock à décimales (2,5 kg) doit garder l'écart exact.
  alter column quantite type numeric;

-- p_quantite : unités reçues ou perdues ; pour un comptage, la quantité en rayon.
-- L'écart du comptage est calculé ici, produit verrouillé, pour ne pas écraser
-- une vente enregistrée au même moment. Renvoie le nouveau stock.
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
  v_uid uuid := auth.uid();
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

revoke execute on function public.mouvementer_stock(uuid, text, integer, numeric, uuid, text) from public, anon;
grant execute on function public.mouvementer_stock(uuid, text, integer, numeric, uuid, text) to authenticated;
