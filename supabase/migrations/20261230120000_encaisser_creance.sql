-- Paiements d'un crédit enregistrés un par un depuis le site : chacun est une
-- entrée de caisse datée, avec le même motif que l'application mobile.
alter table public.creances
  add constraint creances_id_commercant_key unique (id, commercant_id);

alter table public.caisse
  add column creance_id uuid,
  add column mode_paiement text check (mode_paiement in ('especes', 'mobile_money', 'virement', 'autre')),
  -- Composite : le lien n'est accepté que vers un crédit de la même boutique.
  -- Supprimer le crédit garde l'argent reçu en caisse.
  add constraint caisse_creance_meme_commercant_fkey
    foreign key (creance_id, commercant_id) references public.creances (id, commercant_id)
    on delete set null (creance_id);

create index caisse_creance_id_idx on public.caisse (creance_id) where creance_id is not null;

create or replace function public.encaisser_creance(
  p_creance_id uuid,
  p_montant numeric,
  p_mode text,
  p_date date default null
)
returns void
language plpgsql
security invoker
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
   where id = p_creance_id and commercant_id = auth.uid() for update;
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
    values (auth.uid(), 'entree', 'caisse', p_montant,
      'Remboursement ' || v_creance.client_nom || ' — ' || v_libelle,
      -- Aujourd'hui : l'heure réelle ; jour passé : ce jour-là.
      case when v_jour = current_date then now() else v_jour::timestamptz end,
      p_creance_id, p_mode);
end;
$$;

revoke execute on function public.encaisser_creance(uuid, numeric, text, date) from public, anon;
grant execute on function public.encaisser_creance(uuid, numeric, text, date) to authenticated;
