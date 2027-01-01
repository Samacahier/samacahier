// Moyens de paiement proposés à la saisie : chaque boutique choisit les siens et
// peut en ajouter, enregistrés sous leur nom.
export const MOYENS = [
  { value: "especes", label: "Espèces" },
  { value: "mobile_money", label: "Mobile money" },
  { value: "virement", label: "Virement" },
  { value: "cheque", label: "Chèque" },
  { value: "autre", label: "Autre" },
] as const;

export type Moyen = string;

export const MOYENS_PAR_DEFAUT: string[] = ["especes", "mobile_money", "virement", "autre"];

export const ajoutes = (actifs: string[]) => actifs.filter((a) => !MOYENS.some((m) => m.value === a));

// `courant` : une opération déjà enregistrée garde son moyen, même retiré depuis.
export function moyensProposes(actifs: string[], courant?: string | null): { value: string; label: string }[] {
  const tous = [...ajoutes(actifs), ...(courant && !actifs.includes(courant) ? ajoutes([courant]) : [])];
  return [
    ...MOYENS.filter((m) => actifs.includes(m.value) || m.value === courant),
    ...tous.map((nom) => ({ value: nom, label: nom })),
  ];
}

// Refus d'un nom ajouté, ou null s'il convient.
export function refusNouveauMoyen(nom: string, actifs: string[]): string | null {
  const net = nom.trim().toLocaleLowerCase("fr");
  if (!net || net.length > 30) return "Le nom doit faire de 1 à 30 caractères.";
  const pris = [...MOYENS.flatMap((m) => [m.value, m.label]), "inconnu", "Non précisé", ...actifs];
  if (pris.some((p) => p.toLocaleLowerCase("fr") === net)) return "Ce moyen existe déjà.";
  return actifs.length >= 12 ? "Vous avez atteint le nombre maximum de moyens." : null;
}
