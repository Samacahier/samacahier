"use client";

import { useState } from "react";
import AdminNavLinks from "@/components/navigation/AdminNavLinks";
import { useRouter } from "next/navigation";
import { Menu, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { RoleEquipe } from "@/lib/admin/permissions";

// En-tête sticky mobile (<1024px) pour l'espace admin : AdminSidebar est
// masquée en dessous de 1024px (lg:flex), ce qui ne laissait aucun moyen
// de naviguer sur téléphone.
export default function AdminMobileHeader({ role }: { role: RoleEquipe | null }) {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/admin");
    router.refresh();
  }

  return (
    <>
      <header data-role={role ?? undefined} className="fixed inset-x-0 top-0 z-30 flex h-[72px] items-center justify-between border-b border-line bg-card px-6 lg:hidden">
        <span className="text-[17px] font-extrabold text-ink">
          Sama<span className="text-accent">·</span>Cahier
        </span>
        <button
          type="button"
          onClick={() => setOuvert(true)}
          aria-label="Menu de navigation"
          className="flex h-[38px] w-[38px] items-center justify-center rounded-[10px] bg-secondary"
        >
          <Menu className="h-[18px] w-[18px] text-ink" />
        </button>
      </header>

      {ouvert && (
        <div
          className="fixed inset-0 z-[100] bg-ink/55 lg:hidden"
          onClick={() => setOuvert(false)}
        >
          <div
            className="absolute top-0 right-0 flex h-full w-[260px] flex-col gap-6 border-l border-line bg-card p-6"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setOuvert(false)}
              aria-label="Fermer le menu"
              className="flex h-[34px] w-[34px] items-center justify-center self-end rounded-[10px] bg-secondary"
            >
              <X className="h-[16px] w-[16px] text-ink" />
            </button>

            <AdminNavLinks role={role} onNavigate={() => setOuvert(false)} onSignOut={handleSignOut} />
          </div>
        </div>
      )}
    </>
  );
}
