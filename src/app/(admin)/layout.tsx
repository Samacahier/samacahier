import type { ReactNode } from "react";
import AdminSidebar from "@/components/navigation/AdminSidebar";
import AdminMobileHeader from "@/components/navigation/AdminMobileHeader";
import RechercheGlobale from "@/components/admin/RechercheGlobale";
import { PERMISSIONS_PAR_ROLE } from "@/lib/admin/menu";
import { getRoleEquipe } from "@/lib/admin/permissions";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  // Null sur la page de connexion /admin (non protégée) : pas de menu à montrer.
  const role = await getRoleEquipe();

  return (
    <div className="min-h-screen bg-page pt-[72px] text-ink lg:pt-0 lg:pl-64">
      <AdminMobileHeader role={role} />
      {role && PERMISSIONS_PAR_ROLE[role].includes("boutiques.voir") && (
        <div className="relative z-20 border-b border-line bg-card px-6 py-3">
          <RechercheGlobale />
        </div>
      )}
      {children}
      <AdminSidebar role={role} />
    </div>
  );
}
