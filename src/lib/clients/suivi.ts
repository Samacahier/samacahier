// Ce qu'un client doit, ses retards et ses paiements. Sans interface ni base.
import { normaliserTelephoneSenegal } from "@/lib/admin/relance";

export const DELAI_RETARD_JOURS = 30;

export type Credit = {
  id: string;
  client_id: string | null;
  client_nom: string;
  montant: number;
  montant_rembourse: number;
  statut: string;
  date_echeance: string | null;
  created_at: string;
};

export type Paiement = {
  creance_id: string | null;
  montant: number;
  motif: string | null;
  mode_paiement: string | null;
  date_mouvement: string;
};

const cle = (nom: string) => nom.trim().toLocaleLowerCase("fr");

export const reste = (c: Pick<Credit, "montant" | "montant_rembourse" | "statut">) =>
  c.statut === "soldee" ? 0 : Math.max(0, c.montant - c.montant_rembourse);

export const totalDu = (credits: Credit[]) => credits.reduce((s, c) => s + reste(c), 0);

// Le délai ne vaut que pour un crédit sans échéance.
export function estEnRetard(credit: Credit, aujourdHui: string, delai = DELAI_RETARD_JOURS): boolean {
  if (reste(credit) <= 0) return false;
  if (credit.statut === "en_retard") return true;
  let limite = credit.date_echeance;
  if (!limite) {
    const jour = new Date(`${credit.created_at.slice(0, 10)}T00:00:00Z`);
    jour.setUTCDate(jour.getUTCDate() + delai);
    limite = jour.toISOString().slice(0, 10);
  }
  return limite < aujourdHui;
}

// Un crédit saisi à la main n'a pas toujours de client lié : le nom en tient lieu.
export function creditsDuClient<C extends Credit>(client: { id: string; nom: string }, credits: C[]): C[] {
  return credits.filter((c) =>
    c.client_id ? c.client_id === client.id : cle(c.client_nom) === cle(client.nom),
  );
}

// Les remboursements saisis sur le téléphone ne portent que le nom : on ne les
// rattache que si aucun autre client ne s'appelle pareil.
export function paiementsDuClient(
  client: { nom: string },
  idsCredits: Set<string>,
  paiements: Paiement[],
  nomsClients: string[],
): Paiement[] {
  const nomUnique = nomsClients.filter((n) => cle(n) === cle(client.nom)).length === 1;
  const prefixe = `remboursement ${cle(client.nom)} — `;

  return paiements
    .filter((p) =>
      p.creance_id
        ? idsCredits.has(p.creance_id)
        : nomUnique && Boolean(p.motif?.toLocaleLowerCase("fr").startsWith(prefixe)),
    )
    .sort((a, b) => b.date_mouvement.localeCompare(a.date_mouvement));
}

export type Retard = { cle: string; clientId: string | null; nom: string; montant: number };

export function retardsParClient(credits: Credit[], aujourdHui: string, delai = DELAI_RETARD_JOURS): Retard[] {
  const retards = new Map<string, Retard>();
  for (const c of credits.filter((credit) => estEnRetard(credit, aujourdHui, delai))) {
    const k = c.client_id ?? `nom:${cle(c.client_nom)}`;
    const retard = retards.get(k) ?? { cle: k, clientId: c.client_id, nom: c.client_nom, montant: 0 };
    retard.montant += reste(c);
    retards.set(k, retard);
  }
  return [...retards.values()].sort((a, b) => b.montant - a.montant);
}

export function lienRelanceClient(
  telephone: string | null,
  nomClient: string,
  montant: number,
  nomCommerce: string,
): string | null {
  const numero = normaliserTelephoneSenegal(telephone);
  if (!numero || montant <= 0) return null;
  const message = `Bonjour ${nomClient}, c'est ${nomCommerce}. Il vous reste ${montant.toLocaleString("fr-FR")} FCFA à régler. Merci !`;
  return `https://wa.me/${numero}?text=${encodeURIComponent(message)}`;
}
