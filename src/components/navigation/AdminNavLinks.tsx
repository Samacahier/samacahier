"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LIEN_COMPTE, groupesVisibles, lienVisible, type EntreeMenu } from "@/lib/admin/menu";
import type { RoleEquipe } from "@/lib/admin/permissions";

function estActif(pathname: string, lien: EntreeMenu) {
  return (
    pathname === lien.href ||
    pathname.startsWith(`${lien.href}/`) ||
    (!!lien.aussi && pathname.startsWith(lien.aussi))
  );
}

// Menu partagé par la barre latérale et le tiroir mobile.
export default function AdminNavLinks({
  role,
  onNavigate,
  onSignOut,
}: {
  role: RoleEquipe | null;
  onNavigate?: () => void;
  onSignOut: () => void;
}) {
  const pathname = usePathname();
  const groupes = groupesVisibles(role);

  function lien(entree: EntreeMenu) {
    return (
      <Link
        key={entree.href}
        href={entree.href}
        onClick={onNavigate}
        className={`rounded-xl px-4 py-2.5 text-base font-medium transition-colors ${
          estActif(pathname, entree) ? "bg-accent text-white" : "text-ink-muted hover:bg-page"
        }`}
      >
        {entree.label}
      </Link>
    );
  }

  return (
    <>
      <nav className="flex flex-col gap-5 overflow-y-auto">
        {groupes.map((groupe) => (
          <div key={groupe.titre} className="flex flex-col gap-1.5">
            <p className="px-4 text-xs font-semibold uppercase tracking-wide text-ink-muted">{groupe.titre}</p>
            {groupe.entrees.map(lien)}
          </div>
        ))}
      </nav>

      <div className="mt-auto flex flex-col gap-1.5 border-t border-line pt-4">
        {lienVisible(role, LIEN_COMPTE) && lien(LIEN_COMPTE)}
        <button
          type="button"
          onClick={onSignOut}
          className="w-full rounded-xl px-4 py-2.5 text-left text-base font-medium text-ink-muted transition-colors hover:bg-page"
        >
          Déconnexion
        </button>
      </div>
    </>
  );
}
