"use client";

import AdminNavLinks from "@/components/navigation/AdminNavLinks";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { RoleEquipe } from "@/lib/admin/permissions";

export default function AdminSidebar({ role }: { role: RoleEquipe | null }) {
  const router = useRouter();

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/admin");
    router.refresh();
  }

  return (
    <aside data-role={role ?? undefined} className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col gap-6 border-r border-line bg-card p-7 lg:flex">
      <div className="text-2xl font-semibold text-ink">
        Sama<span className="text-accent">·</span>Cahier
      </div>

      <AdminNavLinks role={role} onSignOut={handleSignOut} />
    </aside>
  );
}
