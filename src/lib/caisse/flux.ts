// Moyen de paiement, catégorie et soldes des mouvements. Sans interface ni base.

export const MODES = {
  especes: "Espèces",
  mobile_money: "Mobile money",
  virement: "Virement",
  cheque: "Chèque",
  autre: "Autre",
  inconnu: "Non précisé",
} as const;

// Un moyen ajouté par le commerçant est enregistré sous son propre nom.
export type Mode = string;
export type ModeSaisi = string;
export const libelleMode = (mode: Mode): string => (Object.hasOwn(MODES, mode) ? MODES[mode as keyof typeof MODES] : mode);
export const MODES_SAISIS: ModeSaisi[] = ["especes", "mobile_money", "virement", "cheque", "autre"];

export type Flux = {
  type_mouvement: "entree" | "sortie";
  montant: number;
  motif: string | null;
  date_mouvement: string;
  vente_id: string | null;
  depense_id: string | null;
  mode_paiement: string | null;
  ventes?: { mode_paiement: string | null } | null;
  depenses?: { mode_paiement: string | null; categorie: string | null } | null;
};

// Les remboursements saisis sur le téléphone n'ont le moyen que dans leur libellé.
function modeDuMotif(motif: string | null): Mode | null {
  if (!motif?.startsWith("Remboursement ")) return null;
  const libelle = motif.split(" — ").pop()?.toLocaleLowerCase("fr");
  if (libelle === "wave" || libelle === "orange money") return "mobile_money";
  const trouve = Object.entries(MODES).find(([, nom]) => nom.toLocaleLowerCase("fr") === libelle);
  return trouve ? (trouve[0] as Mode) : null;
}

export function modeDe(m: Flux): Mode {
  const enregistre = m.mode_paiement ?? m.ventes?.mode_paiement ?? m.depenses?.mode_paiement;
  if (enregistre) return enregistre;
  return modeDuMotif(m.motif) ?? "inconnu";
}

export const APPORT = "Apport personnel";
export const RETRAIT = "Retrait personnel";
export const TRANSFERT = "Transfert";

export function categorieDe(m: Flux): string {
  if (m.vente_id) return "Vente";
  if (m.depense_id) return m.depenses?.categorie?.trim() || "Dépense";
  if (m.motif?.startsWith("Remboursement ")) return "Remboursement de crédit";
  const connue = [APPORT, RETRAIT, TRANSFERT].find((c) => m.motif?.startsWith(c));
  return connue ?? (m.type_mouvement === "entree" ? "Autre entrée" : "Autre sortie");
}

const signe = (m: Flux) => (m.type_mouvement === "entree" ? m.montant : -m.montant);

// `initial` : le fond de départ, compté en espèces.
export function soldesParMode(mouvements: Flux[], initial: number): Record<Mode, number> {
  const soldes: Record<Mode, number> = { especes: initial, mobile_money: 0, virement: 0, cheque: 0, autre: 0, inconnu: 0 };
  for (const m of mouvements) soldes[modeDe(m)] = (soldes[modeDe(m)] ?? 0) + signe(m);
  return soldes;
}

// Un transfert change le moyen, pas l'argent détenu : il ne compte ni en entrée ni en sortie.
export function totaux(mouvements: Flux[]): { entrees: number; sorties: number } {
  const total = { entrees: 0, sorties: 0 };
  for (const m of mouvements) {
    if (categorieDe(m) === TRANSFERT) continue;
    total[m.type_mouvement === "entree" ? "entrees" : "sorties"] += m.montant;
  }
  return total;
}

export function filtrer<M extends Flux>(
  mouvements: M[],
  filtres: { debut: string; fin: string; categorie: string; mode: string },
): M[] {
  return mouvements.filter((m) => {
    const jour = m.date_mouvement.slice(0, 10);
    return (
      jour >= filtres.debut &&
      jour <= filtres.fin &&
      (!filtres.categorie || categorieDe(m) === filtres.categorie) &&
      (!filtres.mode || modeDe(m) === filtres.mode)
    );
  });
}

export function lignesDeTransfert(montant: number, de: ModeSaisi, vers: ModeSaisi) {
  const motif = `${TRANSFERT} — ${libelleMode(de)} vers ${libelleMode(vers)}`;
  return [
    { type_mouvement: "sortie" as const, montant, motif, mode_paiement: de },
    { type_mouvement: "entree" as const, montant, motif, mode_paiement: vers },
  ];
}
