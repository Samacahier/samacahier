// Libellés et filtres du journal d'audit (/admin/journal). Module pur : pas
// de "use server", importable par la page et testable seul.

// Toutes les actions écrites dans admin_logs : par SQL (journaliser_admin,
// inserts historiques) et par le site (journaliser). Les anciennes lignes
// gardent leurs noms d'action (mot de passe, correction d'infos, motifs).
export const LIBELLES_ACTION: Record<string, string> = {
  activation: "Compte réactivé",
  desactivation: "Compte suspendu",
  reinitialisation_code: "Code de l'app réinitialisé",
  liberation_numero: "Numéro libéré",
  ouvrir_acces_boutique: "Accès aux données ouvert",
  definir_role_equipe: "Rôle d'équipe modifié",
  refus_permission: "Action refusée",
  maintenance_activee: "Maintenance activée",
  maintenance_desactivee: "Maintenance désactivée",
  reglage_inactivite: "Durée d'inactivité modifiée",
  suppression_compte: "Compte supprimé par le commerçant",
  reinitialisation_mot_de_passe: "Mot de passe réinitialisé",
  correction_infos: "Correction d'infos",
  motif_reinitialisation_code: "Motif de réinitialisation du code",
  motif_liberation_numero: "Motif de libération du numéro",
};

export const LIBELLES_CIBLE: Record<string, string> = {
  boutique: "Boutique",
  compte: "Compte",
  equipe: "Équipe",
  plateforme: "Plateforme",
};

export const LIBELLES_RESULTAT: Record<string, string> = {
  succes: "Réussi",
  refus: "Refusé",
  erreur: "Erreur",
};

export type FiltresJournal = {
  page: number;
  admin: string | null;
  action: string | null;
  cible: string | null;
  du: string | null;
  au: string | null;
};

type Params = Record<string, string | string[] | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE_MAX = 10000;

// Première valeur, coupée à 100 caractères : l'URL est saisie par n'importe qui.
function brut(valeur: string | string[] | undefined): string {
  const v = Array.isArray(valeur) ? valeur[0] : valeur;
  return (v ?? "").trim().slice(0, 100);
}

function lirePage(valeur: string): number {
  if (!/^\d{1,6}$/.test(valeur)) return 1;
  return Math.min(PAGE_MAX, Math.max(1, Math.floor(Number(valeur))));
}

// AAAA-MM-JJ d'un vrai jour du calendrier, sinon null.
export function lireDate(valeur: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valeur);
  if (!m) return null;
  const [annee, mois, jour] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (annee < 2020 || annee > 2100) return null;
  const d = new Date(Date.UTC(annee, mois - 1, jour));
  return d.getUTCMonth() === mois - 1 && d.getUTCDate() === jour ? valeur : null;
}

export function lireFiltresJournal(params: Params): FiltresJournal {
  const admin = brut(params.admin);
  const action = brut(params.action);
  const cible = brut(params.cible);
  let du = lireDate(brut(params.du));
  let au = lireDate(brut(params.au));
  if (du && au && du > au) [du, au] = [au, du];

  return {
    page: lirePage(brut(params.page)),
    admin: UUID.test(admin) ? admin.toLowerCase() : null,
    action: Object.hasOwn(LIBELLES_ACTION, action) ? action : null,
    cible: Object.hasOwn(LIBELLES_CIBLE, cible) ? cible : null,
    du,
    au,
  };
}

// journaliser_admin attend un uuid : un identifiant venu du navigateur (ou
// un repère comme « maintenance ») ferait échouer l'écriture, donc perdre le
// refus. Il passe alors dans le détail, coupé à 100 caractères.
export function cibleJournal(
  cibleId: string | undefined,
  detail: string | undefined,
): { cibleId: string | null; detail: string | null } {
  if (cibleId === undefined || UUID.test(cibleId)) {
    return { cibleId: cibleId ?? null, detail: detail ?? null };
  }
  const repere = `cible=${String(cibleId).slice(0, 100)}`;
  return { cibleId: null, detail: detail ? `${detail} ${repere}` : repere };
}

export function hrefJournal(filtres: FiltresJournal, page: number): string {
  const query = new URLSearchParams();
  for (const cle of ["admin", "action", "cible", "du", "au"] as const) {
    const valeur = filtres[cle];
    if (valeur) query.set(cle, valeur);
  }
  if (page > 1) query.set("page", String(page));
  const qs = query.toString();
  return `/admin/journal${qs ? `?${qs}` : ""}`;
}

// Bornes de la période en UTC (heure de Dakar) : du 00:00 inclus au
// lendemain de `au` 00:00 exclu.
export function bornesPeriode(filtres: FiltresJournal): { depuis: string | null; avant: string | null } {
  const lendemain = (jour: string) => {
    const d = new Date(`${jour}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString();
  };
  return {
    depuis: filtres.du ? `${filtres.du}T00:00:00.000Z` : null,
    avant: filtres.au ? lendemain(filtres.au) : null,
  };
}
