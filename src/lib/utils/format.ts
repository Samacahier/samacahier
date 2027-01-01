// « 2026-12-31 » → « 31/12/2026 », sans passer par Date (pas de décalage de fuseau).
export const dateFr = (iso: string): string => iso.slice(0, 10).split("-").reverse().join("/");

// Les montants des phrases du journal arrivent bruts de la base : « 145000 FCFA ».
export const montantsLisibles = (texte: string): string =>
  texte.replace(/\d{4,}(?=(?:[.,]\d+)? (?:FCFA|→))/g, (n) => Number(n).toLocaleString("fr-FR"));
