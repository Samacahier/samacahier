// Textes et calculs communs à l'écran et au PDF d'un devis ou d'une facture.

// Espace ordinaire : la police du PDF ne connaît pas l'espace fine des milliers.
export const montant = (n: number) => `${n.toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " ")} FCFA`;

export const dateFr = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

export function finValidite(dateEmission: string, jours: number | null): string | null {
  if (!jours) return null;
  const jour = new Date(`${dateEmission}T00:00:00Z`);
  jour.setUTCDate(jour.getUTCDate() + jours);
  return jour.toISOString().slice(0, 10);
}

export type Paiement = { libelle: string; encaisse: number; reste: number };

// Le paiement d'une facture suit la vente et son crédit, pas le document émis.
export function paiementFacture(
  total: number,
  vente: { statut: string; montant_encaisse: number | null } | null,
  credit: { montant: number; montant_rembourse: number; statut: string } | null,
): Paiement | null {
  if (!vente) return null;
  let reste = 0;
  if (vente.statut !== "paye") {
    reste = credit
      ? credit.statut === "soldee"
        ? 0
        : Math.max(0, credit.montant - credit.montant_rembourse)
      : Math.max(0, total - (vente.montant_encaisse ?? 0));
  }
  const libelle = reste === 0 ? "Payée" : reste < total ? "Payée en partie" : "Non payée";
  return { libelle, encaisse: total - reste, reste };
}

type Credit = { montant: number; montant_rembourse: number; statut: string };

// Une vente à crédit remboursée ensuite n'est pas réécrite : son crédit dit où elle en est.
export function etatVente<S extends string>(vente: {
  statut: S;
  montant_total: number;
  montant_encaisse: number | null;
  creances?: Credit | Credit[] | null;
}): { statut: S | "paye"; encaisse: number; reste: number } {
  const credit = (Array.isArray(vente.creances) ? vente.creances[0] : vente.creances) ?? null;
  const { encaisse, reste } = paiementFacture(vente.montant_total, vente, credit)!;
  return { statut: reste === 0 ? "paye" : vente.statut, encaisse, reste };
}
