"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { RoleEquipe } from "@/lib/admin/permissions";

// `role` : le menu sera adapté au rôle dans une tâche suivante.
export default function AdminSidebar({ role }: { role: RoleEquipe | null }) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/admin");
    router.refresh();
  }

  const LIENS = [
    { href: "/admin/vue-ensemble", label: "Vue d'ensemble" },
    { href: "/admin/dashboard", label: "Commerçants", aussi: "/admin/commercants" },
    { href: "/admin/activite", label: "Suivi d'activité" },
    { href: "/admin/rapports", label: "Rapports plateforme" },
    { href: "/admin/journal", label: "Journal d'activité" },
    { href: "/admin/compte", label: "Mon compte" },
  ];

  return (
    <aside data-role={role ?? undefined} className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-card p-7 lg:flex">
      <div className="mb-10 text-2xl font-semibold text-ink">
        Sama<span className="text-accent">·</span>Cahier
      </div>

      <nav className="flex flex-col gap-1.5">
        {LIENS.map((lien) => {
          const actif =
            pathname === lien.href ||
            pathname.startsWith(`${lien.href}/`) ||
            (lien.aussi && pathname.startsWith(lien.aussi));

          return (
            <Link
              key={lien.href}
              href={lien.href}
              className={`rounded-xl px-4 py-2.5 text-base font-medium transition-colors ${
                actif ? "bg-accent text-white" : "text-ink-muted hover:bg-page"
              }`}
            >
              {lien.label}
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto border-t border-line pt-4">
        <button
          type="button"
          onClick={handleSignOut}
          className="w-full rounded-xl px-4 py-2.5 text-left text-base font-medium text-ink-muted transition-colors hover:bg-page"
        >
          Déconnexion
        </button>
      </div>
    </aside>
  );
}
