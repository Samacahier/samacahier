-- Améliorations V1 issues de l'audit de sécurité (2026-11-08).

-- 1) Stockage des images (logos, avatars).
--
-- a) Taille et type limités à l'envoi. Aucune limite n'existait : n'importe
--    quel fichier (HTML, SVG avec script…) pouvait être hébergé publiquement
--    sur le domaine Supabase du projet. 5 Mo pour accepter les photos de
--    téléphone (50 images existantes dépassent 2 Mo). SVG exclu : il peut
--    contenir du code. Les fichiers déjà en place ne sont pas touchés.
update storage.buckets
   set file_size_limit = 5242880,
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']
 where id in ('logos', 'avatars');

-- b) Fin du listing public. Les policies *_public_read autorisaient n'importe
--    qui (même sans compte) à lister tous les fichiers des deux buckets, donc
--    les identifiants de tous les comptes (dossier = id utilisateur) et les
--    noms de fichiers d'origine. Les buckets restent publics : les images
--    s'affichent toujours par leur URL publique, sans policy de lecture.
--    Chacun ne peut plus lister que son propre dossier.
drop policy if exists "logos_public_read" on storage.objects;
drop policy if exists "avatars_public_read" on storage.objects;

create policy "logos_owner_read"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'logos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars_owner_read"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 2) Montants cohérents.
--
-- Aucune contrainte n'empêchait un montant négatif (ex. vente de -1 000 000
-- FCFA) qui fausse les soldes et les chiffres du tableau de bord admin.
-- NOT VALID : appliqué à toute nouvelle saisie ou modification, sans
-- bloquer les données déjà en base (4 ventes existantes ont une quantité
-- nulle ou négative ; à corriger à la main depuis l'interface).
-- Le stock (stocks.quantite) peut rester négatif : c'est voulu (vente avant
-- réapprovisionnement), l'alerte de seuil le signale.
alter table public.ventes
  add constraint ventes_montants_positifs check (
    montant_total >= 0
    and prix_unitaire >= 0
    and quantite > 0
    and remise >= 0
    and coalesce(montant_encaisse, 0) >= 0
  ) not valid;

alter table public.depenses
  add constraint depenses_montant_positif check (montant >= 0) not valid;

alter table public.caisse
  add constraint caisse_montant_positif check (montant >= 0) not valid;

alter table public.creances
  add constraint creances_montants_positifs check (montant >= 0 and montant_rembourse >= 0) not valid;

alter table public.stocks
  add constraint stocks_prix_positifs check (
    coalesce(prix_achat, 0) >= 0 and coalesce(prix_vente, 0) >= 0 and seuil_alerte >= 0
  ) not valid;
