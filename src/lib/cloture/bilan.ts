// Récapitulatif d'une journée et espèces attendues dans le tiroir. Sans interface ni base.
import { modeDe, soldesParMode, totaux, type Flux } from "@/lib/caisse/flux";
import { encaisse, type MouvementCaisse } from "@/lib/rapports/indicateurs";

export const COUPURES = [10000, 5000, 2000, 1000, 500, 250, 200, 100, 50, 25, 10, 5] as const;

export type Mouvement = Flux & MouvementCaisse;
type Vente = { montant_total: number; montant_encaisse: number | null; statut: string };

const somme = <T>(liste: T[], valeur: (element: T) => number) => liste.reduce((s, e) => s + valeur(e), 0);
const jourDe = (m: { date_mouvement: string }) => m.date_mouvement.slice(0, 10);

export function bilanDuJour(
  jour: string,
  ventes: Vente[],
  depenses: { montant: number }[],
  credits: { montant: number }[],
  // Tous les mouvements jusqu'à ce jour inclus : le solde du soir en dépend.
  mouvements: Mouvement[],
  soldeInitialCaisse: number,
) {
  const duJour = mouvements.filter((m) => jourDe(m) === jour);
  const soldes = soldesParMode(
    mouvements.filter((m) => m.type_poche === "caisse" && jourDe(m) <= jour),
    soldeInitialCaisse,
  );

  return {
    nombreVentes: ventes.length,
    totalVentes: somme(ventes, (v) => v.montant_total),
    encaisse: encaisse(mouvements, jour, jour),
    aCredit: somme(
      ventes.filter((v) => v.statut !== "paye"),
      (v) => v.montant_total - (v.montant_encaisse ?? 0),
    ),
    depenses: somme(depenses, (d) => d.montant),
    ...totaux(duJour),
    soldeCaisse: somme(Object.values(soldes), (s) => s),
    soldes,
    creditsDuJour: { nombre: credits.length, montant: somme(credits, (c) => c.montant) },
  };
}

// Attendu = dernier comptage + espèces entrées − espèces sorties depuis. Sans
// comptage antérieur, on part du solde en espèces calculé depuis le début.
export function especesAttendues(
  jour: string,
  mouvements: Mouvement[],
  soldeInitialCaisse: number,
  dernier: { jour: string; compte: number } | null,
) {
  const caisse = mouvements.filter((m) => m.type_poche === "caisse" && jourDe(m) <= jour);
  const depuis = caisse.filter((m) => jourDe(m) > (dernier?.jour ?? ""));
  const especes = (liste: Mouvement[], sens: "entree" | "sortie") =>
    somme(
      liste.filter((m) => m.type_mouvement === sens && modeDe(m) === "especes"),
      (m) => m.montant,
    );

  const periode = dernier ? depuis : caisse.filter((m) => jourDe(m) === jour);
  const entrees = especes(periode, "entree");
  const sorties = especes(periode, "sortie");
  const attendu = dernier
    ? dernier.compte + entrees - sorties
    : soldesParMode(caisse, soldeInitialCaisse).especes;

  return {
    fond: attendu - entrees + sorties,
    entrees,
    sorties,
    attendu,
    // Mouvements de la période dont le moyen n'est pas connu : signalés, pas comptés.
    sansMoyen: somme(
      periode.filter((m) => modeDe(m) === "inconnu"),
      (m) => m.montant,
    ),
  };
}

export const totalCompte = (comptage: Record<number, number>, autres: number) =>
  somme(Object.entries(comptage), ([valeur, nombre]) => (nombre > 0 ? Number(valeur) * Math.floor(nombre) : 0)) +
  Math.max(0, autres);

export function messageEcart(compte: number, attendu: number): { juste: boolean; texte: string } {
  const ecart = compte - attendu;
  if (ecart === 0) return { juste: true, texte: "Tout est juste" };
  const montant = `${Math.abs(ecart).toLocaleString("fr-FR")} FCFA`;
  return { juste: false, texte: ecart < 0 ? `Il manque ${montant}` : `Il y a ${montant} de plus` };
}

export function texteBilan(nomCommerce: string, jour: string, bilan: ReturnType<typeof bilanDuJour>): string {
  const fcfa = (montant: number) => `${montant.toLocaleString("fr-FR")} FCFA`;
  return [
    `${nomCommerce} — bilan du ${jour.split("-").reverse().join("/")}`,
    `Ventes : ${bilan.nombreVentes} · ${fcfa(bilan.totalVentes)}`,
    `Encaissé : ${fcfa(bilan.encaisse)}`,
    `À crédit : ${fcfa(bilan.aCredit)}`,
    `Dépensé : ${fcfa(bilan.depenses)}`,
    `En caisse : ${fcfa(bilan.soldeCaisse)}`,
  ].join("\n");
}
