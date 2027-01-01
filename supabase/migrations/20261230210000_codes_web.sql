-- Connexion au site avec l'application : le téléphone lié affiche un code à
-- 8 chiffres, valable 5 minutes et une seule fois. Le code habituel à 4
-- chiffres ne suffit jamais à entrer depuis un navigateur.
--
-- Comme `appareils` : RLS sans aucune règle ni droit client, seule la fonction
-- serveur « acces » (service_role) y touche.
create table public.codes_web (
  commercant_id uuid primary key references auth.users (id) on delete cascade,
  code_hash text not null,
  essais integer not null default 0,
  expire_le timestamptz not null
);

alter table public.codes_web enable row level security;
revoke all on public.codes_web from public, anon, authenticated;
grant all on public.codes_web to service_role;

create function public.creer_code_web(p_user_id uuid, p_appareil_id text)
returns table (code text, telephone text, erreur text)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_tel text;
  v_code text;
begin
  -- Seul le téléphone lié peut demander un code ; on ne lie rien ici.
  if not exists (select 1 from public.appareils a where a.commercant_id = p_user_id and a.appareil_id = p_appareil_id) then
    return query select null::text, null::text, 'autre_appareil'::text;
    return;
  end if;
  select c.telephone into v_tel from public.codes_acces c where c.user_id = p_user_id;
  if v_tel is null then
    return query select null::text, null::text, 'numero_absent'::text;
    return;
  end if;

  v_code := lpad((('x' || encode(gen_random_bytes(4), 'hex'))::bit(32)::bigint % 100000000)::text, 8, '0');
  insert into public.codes_web (commercant_id, code_hash, essais, expire_le)
    values (p_user_id, crypt(v_code, gen_salt('bf', 8)), 0, now() + interval '5 minutes')
    on conflict (commercant_id) do update
      set code_hash = excluded.code_hash, essais = 0, expire_le = excluded.expire_le;
  return query select v_code, v_tel, null::text;
end;
$$;

create function public.verifier_code_web(p_telephone text, p_code text)
returns table (user_id uuid, erreur text)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_ligne public.codes_web%rowtype;
begin
  -- Un téléphone délié depuis la demande annule le code.
  select w.* into v_ligne
    from public.codes_web w
    join public.codes_acces c on c.user_id = w.commercant_id
    join public.appareils a on a.commercant_id = w.commercant_id
   where c.telephone = public.normaliser_telephone(p_telephone) and w.expire_le > now()
     for update of w;

  if not found then
    -- Même coût qu'un code en attente : on ne révèle pas quels numéros en ont un.
    perform crypt(coalesce(p_code, ''), '$2a$08$aWz7LUNgSzPFL3wAHJNe1.amv.maaQSkLrfjiUABoxC626Rg3CIfG');
    return query select null::uuid, 'incorrect'::text;
    return;
  end if;

  if p_code is null or v_ligne.code_hash <> crypt(p_code, v_ligne.code_hash) then
    if v_ligne.essais + 1 >= 5 then
      delete from public.codes_web w where w.commercant_id = v_ligne.commercant_id;
    else
      update public.codes_web w set essais = w.essais + 1 where w.commercant_id = v_ligne.commercant_id;
    end if;
    return query select null::uuid, 'incorrect'::text;
    return;
  end if;

  delete from public.codes_web w where w.commercant_id = v_ligne.commercant_id;

  if exists (select 1 from auth.users u where u.id = v_ligne.commercant_id and u.banned_until > now())
     or exists (select 1 from public.commercants m where m.id = v_ligne.commercant_id and not m.actif) then
    return query select null::uuid, 'suspendu'::text;
    return;
  end if;
  return query select v_ligne.commercant_id, null::text;
end;
$$;

revoke all on function public.creer_code_web(uuid, text) from public, anon, authenticated;
revoke all on function public.verifier_code_web(text, text) from public, anon, authenticated;
grant execute on function public.creer_code_web(uuid, text) to service_role;
grant execute on function public.verifier_code_web(text, text) to service_role;
