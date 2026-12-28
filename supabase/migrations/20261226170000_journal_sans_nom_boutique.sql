-- Le détail du journal d'audit ne contient plus le nom de la boutique : le nom d'un
-- commerce est souvent celui de son propriétaire, et la ligne porte déjà
-- cible_id / commercant_id ; l'écran du journal résout le nom pour les
-- membres autorisés (admin_noms_boutiques).
-- Corps identique à 20261226160000 sinon (signature, droits, contrôles, ordre des vérifications).
-- Les lignes déjà écrites sont inaltérables : celles d'avant cette migration gardent leur détail.
create or replace function public.admin_reinitialiser_code(
  p_user_id uuid,
  p_liberer_numero boolean default false,
  p_motif text default null
)
returns table (code text, telephone text)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code text;
  v_tel text;
  v_octets bytea;
  v_commercant uuid;
  v_motif text := btrim(coalesce(p_motif, ''));
begin
  if not public.a_permission('comptes.reinitialiser') then
    raise exception using errcode = '42501', message = 'interdit';
  end if;
  if not public.motif_valide(p_motif) then
    raise exception using errcode = '22023', message = 'motif_requis';
  end if;
  if p_user_id = auth.uid() or exists (select 1 from public.equipe_admin e where e.user_id = p_user_id) then
    raise exception using errcode = '42501', message = 'compte_equipe';
  end if;

  select c.telephone into v_tel from public.codes_acces c where c.user_id = p_user_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'aucun_code';
  end if;

  select m.id into v_commercant
    from public.commercants m where m.id = p_user_id;

  if p_liberer_numero then
    delete from public.codes_acces where user_id = p_user_id;
    perform public.journaliser_admin(
      'liberation_numero',
      case when v_commercant is null then 'compte' else 'boutique' end, p_user_id, 'succes',
      'Numéro de l''app libéré',
      v_motif
    );
    return query select null::text, v_tel;
    return;
  end if;

  loop
    v_octets := gen_random_bytes(4);
    -- 32 bits mod 10000 : biais négligeable (< 0,0003 %) pour un code à usage unique.
    v_code := lpad(((get_byte(v_octets, 0)::bigint * 16777216
                   + get_byte(v_octets, 1) * 65536
                   + get_byte(v_octets, 2) * 256
                   + get_byte(v_octets, 3)) % 10000)::text, 4, '0');
    exit when not public.code_trop_simple(v_code);
  end loop;

  update public.codes_acces c
     set code_hash        = crypt(v_code, gen_salt('bf', 8)),
         doit_changer     = true,
         expire_le        = now() + interval '24 hours',
         essais_rates     = 0,
         series_bloquees  = 0,
         bloque_jusqu_a   = null,
         dernier_echec_le = null,
         modifie_le       = now()
   where c.user_id = p_user_id;

  perform public.journaliser_admin(
    'reinitialisation_code',
    case when v_commercant is null then 'compte' else 'boutique' end, p_user_id, 'succes',
    'Code de l''app réinitialisé',
    v_motif
  );

  return query select v_code, v_tel;
end;
$$;
