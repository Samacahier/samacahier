-- Un compte créé par numéro n'a son téléphone que dans « profiles » : la liste
-- d'activité (et ses exports) doit l'afficher, et la recherche des boutiques le trouver.
do $$
declare
  v_source text := pg_get_functiondef('public.admin_activite_commercants'::regproc);
  v_repere text := 'coalesce(nullif(c.telephone, ''''), c.telephone_pro)::text as telephone';
begin
  if position(v_repere in v_source) = 0 then
    raise exception 'admin_activite_commercants a changé : adapter cette migration';
  end if;
  execute replace(v_source, v_repere,
    'coalesce(nullif(c.telephone, ''''), nullif(c.telephone_pro, ''''), p.telephone)::text as telephone');

  v_source := pg_get_functiondef('public.admin_boutiques(text, text, integer, integer)'::regprocedure);
  v_repere := 'or regexp_replace(coalesce(c.telephone, ''''), ''\D'', '''', ''g'') like ''%'' || chiffres || ''%''';
  if position(v_repere in v_source) = 0 then
    raise exception 'admin_boutiques a changé : adapter cette migration';
  end if;
  execute replace(v_source, v_repere, v_repere ||
    ' or exists (select 1 from public.profiles n where n.id = c.id and regexp_replace(coalesce(n.telephone, ''''), ''\D'', '''', ''g'') like ''%'' || chiffres || ''%'')');
end;
$$;
