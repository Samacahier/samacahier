// Calculs des rapports, sans interface ni base.
import type { VenteMarge } from "./marge";

export type ClePeriode = "jour" | "semaine" | "mois" | "tout" | "dates";

const DEBUT_ACTIVITE = "1970-01-01";

export function periode(
  cle: string | undefined,
  aujourdHui: string,
  debut?: string,
  fin?: string,
): { cle: ClePeriode; debut: string; fin: string } {
  if (debut && fin) return { cle: "dates", debut, fin };
  if (cle === "jour") return { cle, debut: aujourdHui, fin: aujourdHui };
  if (cle === "tout") return { cle, debut: DEBUT_ACTIVITE, fin: aujourdHui };
  if (cle === "semaine") {
    const jour = new Date(`${aujourdHui}T00:00:00Z`);
    jour.setUTCDate(jour.getUTCDate() - ((jour.getUTCDay() + 6) % 7));
    return { cle, debut: jour.toISOString().slice(0, 10), fin: aujourdHui };
  }
  return { cle: "mois", debut: `${aujourdHui.slice(0, 7)}-01`, fin: aujourdHui };
}

type Statut = "paye" | "credit" | "impaye";
export type VenteRapport = VenteMarge & { date_vente: string; montant_total: number; statut: Statut };
export type MouvementCaisse = {
  type_mouvement: "entree" | "sortie";
  type_poche: "caisse" | "poche";
  montant: number;
  motif: string | null;
  vente_id: string | null;
  date_mouvement: string;
};
export type Depense = { montant: number; categorie: string | null };

const somme = <T>(liste: T[], valeur: (element: T) => number) => liste.reduce((s, e) => s + valeur(e), 0);

// Argent reçu des clients : ventes encaissées et remboursements de crédits
// (le motif est le même sur le site et sur le mobile).
export function encaisse(mouvements: MouvementCaisse[], debut: string, fin: string): number {
  return somme(
    mouvements.filter((m) => {
      const jour = m.date_mouvement.slice(0, 10);
      return (
        m.type_mouvement === "entree" &&
        jour >= debut &&
        jour <= fin &&
        (m.vente_id !== null || Boolean(m.motif?.startsWith("Remboursement ")))
      );
    }),
    (m) => m.montant,
  );
}

// Argent dans la caisse au soir du dernier jour de la période.
export function soldeCaisse(mouvements: MouvementCaisse[], initial: number, fin: string): number {
  return (
    initial +
    somme(
      mouvements.filter((m) => m.type_poche === "caisse" && m.date_mouvement.slice(0, 10) <= fin),
      (m) => (m.type_mouvement === "entree" ? m.montant : -m.montant),
    )
  );
}

// Le coût de la marchandise est déjà compté à la vente : le retirer une seconde
// fois avec les dépenses fausserait le résultat.
export function chargesExploitation(depenses: Depense[]): number {
  return somme(
    depenses.filter((d) => d.categorie?.trim().toLowerCase() !== "marchandise"),
    (d) => d.montant,
  );
}

export function parStatut(ventes: VenteRapport[]): Record<Statut, { montant: number; nombre: number }> {
  const de = (statut: Statut) => {
    const liste = ventes.filter((v) => v.statut === statut);
    return { montant: somme(liste, (v) => v.montant_total), nombre: liste.length };
  };
  return { paye: de("paye"), credit: de("credit"), impaye: de("impaye") };
}

export type Barre = { libelle: string; montant: number };

function cumuler(paires: [string, number][]): Barre[] {
  const totaux = new Map<string, number>();
  for (const [libelle, montant] of paires) totaux.set(libelle, (totaux.get(libelle) ?? 0) + montant);
  return [...totaux].map(([libelle, montant]) => ({ libelle, montant }));
}

// Par jour ; par mois dès que les ventes couvrent plus de deux mois.
export function ventesDansLeTemps(ventes: VenteRapport[]): Barre[] {
  if (ventes.length === 0) return [];
  const dates = ventes.map((v) => v.date_vente).sort();
  const jours = (Date.parse(dates[dates.length - 1]) - Date.parse(dates[0])) / 86_400_000;
  const parMois = jours > 62;

  return cumuler(ventes.map((v) => [v.date_vente.slice(0, parMois ? 7 : 10), v.montant_total]))
    .sort((a, b) => a.libelle.localeCompare(b.libelle))
    .map(({ libelle, montant }) => {
      const [annee, mois, jour] = libelle.split("-");
      return { libelle: jour ? `${jour}/${mois}` : `${mois}/${annee}`, montant };
    });
}

export function depensesParCategorie(depenses: Depense[]): Barre[] {
  return cumuler(depenses.map((d) => [d.categorie?.trim() || "Sans catégorie", d.montant])).sort(
    (a, b) => b.montant - a.montant,
  );
}

// Argent du commerçant mis ou repris : ni une vente ni une charge, montré à part.
export function mouvementsPersonnels(mouvements: MouvementCaisse[], debut: string, fin: string): { apports: number; retraits: number } {
  const dePeriode = mouvements.filter((m) => {
    const jour = m.date_mouvement.slice(0, 10);
    return jour >= debut && jour <= fin;
  });
  const total = (type: MouvementCaisse["type_mouvement"], motif: string) =>
    somme(
      dePeriode.filter((m) => m.type_mouvement === type && m.motif?.startsWith(motif)),
      (m) => m.montant,
    );
  return { apports: total("entree", "Apport personnel"), retraits: total("sortie", "Retrait personnel") };
}
