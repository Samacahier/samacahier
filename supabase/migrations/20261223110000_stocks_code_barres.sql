-- Code-barres du fabricant (EAN-8, EAN-13, UPC) pour retrouver un produit en le scannant.
-- Facultatif : un produit sans code-barres reste vendable (étiquette QR ou recherche).
-- Les politiques RLS de `stocks` (commercant_id = auth.uid()) couvrent déjà la nouvelle colonne.
alter table public.stocks
  add column if not exists code_barres text;

-- Un même code ne désigne qu'un produit par commerçant ; plusieurs produits sans code restent permis.
create unique index if not exists stocks_commercant_code_barres_key
  on public.stocks (commercant_id, code_barres)
  where code_barres is not null;
