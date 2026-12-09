-- Réinitialisation du code de l'app par un admin.
-- p_liberer_numero = false : génère un code provisoire à 4 chiffres (valable
-- 24 h, l'utilisateur devra en choisir un nouveau) et le renvoie UNE fois.
-- p_liberer_numero = true : supprime la ligne, le numéro redevient libre.
-- Renvoie aussi le numéro lié au compte (celui de la connexion), pour que
-- le code parte vers le bon numéro ; `code` est null quand on libère.
-- Erreurs (message) : interdit, aucun_code.
create or replace function public.admin_reinitialiser_code(p_user_id uuid, p_liberer_numero boolean default false)
returns table (code text, telephone text)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code text;
  v_tel text;
  v_octets bytea;
begin
  if not public.is_admin() then
    raise exception using errcode = 'P0001', message = 'interdit';
  end if;

  select c.telephone into v_tel from public.codes_acces c where c.user_id = p_user_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'aucun_code';
  end if;

  if p_liberer_numero then
    delete from public.codes_acces where user_id = p_user_id;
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
     set code_hash       = crypt(v_code, gen_salt('bf', 8)),
         doit_changer    = true,
         expire_le       = now() + interval '24 hours',
         essais_rates    = 0,
         series_bloquees = 0,
         bloque_jusqu_a  = null,
         modifie_le      = now()
   where c.user_id = p_user_id;

  return query select v_code, v_tel;
end;
$$;

revoke all on function public.admin_reinitialiser_code(uuid, boolean) from public, anon;
grant execute on function public.admin_reinitialiser_code(uuid, boolean) to authenticated;
