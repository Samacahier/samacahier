-- Corrections de l'audit du cahier des charges.

-- Vente hors stock : autorisée par défaut, le commerçant peut la refuser.
alter table public.commercants
  add column vente_hors_stock boolean not null default true;

-- Le contrôle se fait autour de la fonction existante : un refus annule toute la
-- vente. Le téléphone, qui vend hors ligne, n'est pas concerné.
alter function public.enregistrer_vente(jsonb, jsonb, uuid) rename to enregistrer_vente_sans_controle;
revoke execute on function public.enregistrer_vente_sans_controle(jsonb, jsonb, uuid) from public, anon, authenticated;

create function public.enregistrer_vente(p_vente jsonb, p_lignes jsonb, p_vente_id uuid default null)
returns public.ventes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := public.boutique_avec('vendre');
  v_avant jsonb;
  v_vente public.ventes;
  v_manquant record;
begin
  if exists (select 1 from public.commercants where id = v_uid and not vente_hors_stock) then
    select jsonb_object_agg(id, quantite) into v_avant from public.stocks where commercant_id = v_uid;
  end if;

  v_vente := public.enregistrer_vente_sans_controle(p_vente, p_lignes, p_vente_id);

  -- Seul un stock que cette vente fait passer (ou descendre encore) sous zéro
  -- la bloque : un manque déjà là ne gêne pas les autres ventes.
  if v_avant is not null then
    select nom_article, (v_avant->>id::text)::numeric as reste into v_manquant
      from public.stocks
     where commercant_id = v_uid and quantite < 0 and quantite < (v_avant->>id::text)::numeric
     order by nom_article limit 1;
    if found then
      raise exception 'Stock insuffisant : % (il en reste %).', v_manquant.nom_article, trim_scale(greatest(v_manquant.reste, 0));
    end if;
  end if;

  return v_vente;
end;
$$;

revoke execute on function public.enregistrer_vente(jsonb, jsonb, uuid) from public, anon;
grant execute on function public.enregistrer_vente(jsonb, jsonb, uuid) to authenticated;

-- Une dette ne disparaît pas sans argent : « soldée » exige que tout soit payé.
-- Les fonctions de la base (vente corrigée en « payée ») ne sont pas concernées.
create function public.creance_soldee_payee()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user = 'authenticated' and new.statut = 'soldee' and new.montant_rembourse < new.montant
     and (tg_op = 'INSERT' or old.statut <> 'soldee') then
    raise exception 'Encaissez le reste avant de solder ce crédit.';
  end if;
  return new;
end;
$$;

create trigger creances_soldee_payee before insert or update on public.creances
  for each row execute function public.creance_soldee_payee();
