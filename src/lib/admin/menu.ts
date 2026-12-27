import type { RoleEquipe } from "@/lib/admin/permissions";

// Miroir de la fonction SQL a_permission : la base reste la seule source de
// vérité. Cette table ne sert qu'à choisir les liens affichés (confort) ;
// chaque page et chaque action revérifie côté serveur.
export const PERMISSIONS_PAR_ROLE: Record<RoleEquipe, readonly string[]> = {
  super_admin: [
    "tableau_bord.voir",
    "boutiques.voir",
    "boutiques.suspendre",
    "comptes.reinitialiser",
    "donnees_privees.ouvrir",
    "equipe.gerer",
    "audit.voir_tout",
  ],
  support: [
    "tableau_bord.voir",
    "boutiques.voir",
    "boutiques.suspendre",
    "comptes.reinitialiser",
    "donnees_privees.ouvrir",
    "audit.voir_siens",
  ],
  analyste: ["tableau_bord.voir"],
};

// La page /admin/utilisateurs arrive plus tard : le lien reste masqué d'ici là.
export const UTILISATEURS_DISPONIBLE = false;

export type EntreeMenu = {
  href: string;
  label: string;
  // Le lien est visible si le rôle a au moins une de ces permissions.
  permissions: readonly string[];
  // Préfixe supplémentaire qui garde le lien actif (ex. fiche boutique).
  aussi?: string;
  disponible?: boolean;
};

export type GroupeMenu = { titre: string | null; entrees: EntreeMenu[] };

export const GROUPES_MENU: GroupeMenu[] = [
  {
    titre: "Vue générale",
    entrees: [
      { href: "/admin/vue-ensemble", label: "Vue d'ensemble", permissions: ["tableau_bord.voir"] },
      { href: "/admin/activite", label: "Suivi d'activité", permissions: ["tableau_bord.voir"] },
      { href: "/admin/rapports", label: "Rapports plateforme", permissions: ["tableau_bord.voir"] },
    ],
  },
  {
    titre: "Gestion",
    entrees: [
      { href: "/admin/dashboard", label: "Boutiques", permissions: ["boutiques.voir"], aussi: "/admin/commercants" },
      {
        href: "/admin/utilisateurs",
        label: "Utilisateurs",
        permissions: ["boutiques.voir"],
        disponible: UTILISATEURS_DISPONIBLE,
      },
    ],
  },
  {
    titre: "Paramètres",
    entrees: [
      { href: "/admin/equipe", label: "Équipe et rôles", permissions: ["equipe.gerer"] },
      { href: "/admin/journal", label: "Journal d'audit", permissions: ["audit.voir_tout", "audit.voir_siens"] },
    ],
  },
];

// Tout membre actif de l'équipe a accès à son compte.
export const LIEN_COMPTE: EntreeMenu = { href: "/admin/compte", label: "Mon compte", permissions: [] };

export function lienVisible(role: RoleEquipe | null, entree: EntreeMenu): boolean {
  if (!role || entree.disponible === false) return false;
  if (entree.permissions.length === 0) return true;
  const droits = PERMISSIONS_PAR_ROLE[role];
  return entree.permissions.some((p) => droits.includes(p));
}

export function groupesVisibles(role: RoleEquipe | null): GroupeMenu[] {
  return GROUPES_MENU.map((g) => ({ ...g, entrees: g.entrees.filter((e) => lienVisible(role, e)) })).filter(
    (g) => g.entrees.length > 0,
  );
}
