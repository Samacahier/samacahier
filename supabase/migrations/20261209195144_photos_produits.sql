-- Photos des produits (demande d'évolution n°2).
--
-- 1) Colonne photo_url sur stocks : URL publique de la photo (même principe
--    que commercants.logo_url). Nulle = pas de photo.
alter table public.stocks add column if not exists photo_url text;

-- 2) Bucket public « produits ». Mêmes garde-fous que logos/avatars
--    (migration 20261110100000) : 5 Mo maximum, images uniquement, pas de
--    SVG (peut contenir du code). L'application réduit déjà la photo
--    (≈ 800 px, WebP) avant l'envoi : les 5 Mo ne servent qu'en secours.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'produits', 'produits', true, 5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']
)
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 3) Règles d'accès. Chemin : produits/{id du commerçant}/{fichier}.
--    Chacun n'écrit, ne remplace, ne supprime et ne liste que son propre
--    dossier ; l'affichage passe par l'URL publique (pas de listing public).
drop policy if exists "produits_owner_read" on storage.objects;
drop policy if exists "produits_owner_insert" on storage.objects;
drop policy if exists "produits_owner_update" on storage.objects;
drop policy if exists "produits_owner_delete" on storage.objects;

create policy "produits_owner_read"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'produits' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "produits_owner_insert"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'produits' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "produits_owner_update"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'produits' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'produits' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "produits_owner_delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'produits' and (storage.foldername(name))[1] = (select auth.uid())::text);
