// Marge brute : (prix vendu - prix d'achat) × quantité, moins la remise de la vente.
type Ligne = {
  produit_id: string | null;
  quantite: number;
  prix_unitaire: number;
  // Ligne d'un pack : son coût est la somme de ses composants.
  composants?: { produit_id: string; quantite: number }[] | null;
  couts_ventes?: { cout_unitaire: number } | null;
};
export type VenteMarge = Ligne & { remise: number; vente_lignes: Ligne[] };

export type Marge = {
  marge: number;
  // Coût d'achat et montant vendu des seules lignes au prix d'achat connu.
  cout: number;
  chiffre: number;
  // Ventes dont au moins une ligne n'a pas de prix d'achat.
  sansPrix: number;
};

function prixDeRevient(ligne: Ligne, prixAchat: Map<string, number | null>): number | null {
  // Sans coût noté le jour de la vente (prix saisi depuis), le prix actuel en tient lieu.
  if (ligne.couts_ventes) return ligne.couts_ventes.cout_unitaire;
  const prix = (id: string) => prixAchat.get(id) || null;
  if (!ligne.composants) return ligne.produit_id ? prix(ligne.produit_id) : null;
  let total = 0;
  for (const composant of ligne.composants) {
    const achat = prix(composant.produit_id);
    if (achat == null) return null;
    total += achat * composant.quantite;
  }
  return total;
}

export function calculerMarge(ventes: VenteMarge[], prixAchat: Map<string, number | null>): Marge {
  const total: Marge = { marge: 0, cout: 0, chiffre: 0, sansPrix: 0 };

  for (const vente of ventes) {
    // Une vente de l'ancien formulaire n'a pas de lignes : son en-tête en tient lieu.
    const lignes = vente.vente_lignes.length > 0 ? vente.vente_lignes : [vente];
    let brut = 0;
    let connu = 0;
    let cout = 0;
    let incomplete = false;
    for (const ligne of lignes) {
      const montant = ligne.quantite * ligne.prix_unitaire;
      brut += montant;
      // Sans prix d'achat, la marge est inconnue : la ligne ne compte pas.
      const achat = prixDeRevient(ligne, prixAchat);
      if (achat == null) {
        incomplete = true;
        continue;
      }
      connu += montant;
      cout += achat * ligne.quantite;
    }
    // La remise porte sur toute la vente : on n'en retire que la part des lignes comptées.
    const chiffre = connu - (brut > 0 ? (vente.remise * connu) / brut : 0);
    total.chiffre += chiffre;
    total.cout += cout;
    total.marge += chiffre - cout;
    if (incomplete) total.sansPrix += 1;
  }

  return total;
}
