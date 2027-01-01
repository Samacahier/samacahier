// Droits d'un employé, partagés par le proxy, les menus et les écrans.
// La base applique les mêmes règles : ceci ne fait que cacher ce qu'elle refuserait.

export const DROITS = [
  { valeur: "corriger", libelle: "Corriger les ventes", detail: "Modifier ou supprimer une vente, annuler une facture" },
  { valeur: "stock", libelle: "Gérer le stock", detail: "Produits, packs, réapprovisionnement, fournisseurs" },
  { valeur: "argent", libelle: "Gérer l'argent", detail: "Dépenses, trésorerie, clôture du jour" },
  { valeur: "rapports", libelle: "Voir les rapports", detail: "Chiffre d'affaires, marge, bilans" },
] as const;

export type Droit = (typeof DROITS)[number]["valeur"];

export type Boutique = {
  // Identifiant du propriétaire : c'est lui que portent toutes les données.
  id: string;
  proprietaire: boolean;
  droits: Droit[];
  actif: boolean;
};

export const peut = (boutique: Boutique, droit: Droit) =>
  boutique.proprietaire || (boutique.actif && boutique.droits.includes(droit));

const REGLES: [string, (boutique: Boutique) => boolean][] = [
  ["/equipe", (b) => b.proprietaire],
  ["/profil", (b) => b.proprietaire],
  ["/depenses", (b) => peut(b, "argent")],
  ["/caisse", (b) => peut(b, "argent")],
  // La clôture du jour avant les autres rapports.
  ["/rapports/jour", (b) => peut(b, "argent") || peut(b, "rapports")],
  ["/rapports", (b) => peut(b, "rapports")],
  ["/stocks/packs", (b) => peut(b, "stock")],
  ["/fournisseurs", (b) => peut(b, "stock")],
];

export function cheminAutorise(chemin: string, boutique: Boutique): boolean {
  const regle = REGLES.find(([debut]) => chemin === debut || chemin.startsWith(`${debut}/`));
  return regle ? regle[1](boutique) : true;
}

// Les employés se connectent avec leur numéro : le compte technique le porte.
export const DOMAINE_EMPLOYE = "@employe.sama-cahier.com";

// Comptes créés sur le téléphone : leur adresse est technique, jamais affichée.
export const emailAffichable = (email: string | null | undefined) =>
  email && !email.endsWith("@telephone.sama-cahier.com") ? email : "";

/** Numéro sénégalais à 9 chiffres, avec ou sans +221 ; null sinon. */
export function numeroNormalise(saisie: string): string | null {
  const chiffres = saisie.replace(/[\s.()+-]/g, "").replace(/^(00)?221(?=\d{9}$)/, "");
  return /^\d{9}$/.test(chiffres) ? chiffres : null;
}

export function identifiantConnexion(saisie: string): string {
  const numero = saisie.includes("@") ? null : numeroNormalise(saisie);
  return numero ? `${numero}${DOMAINE_EMPLOYE}` : saisie.trim();
}
