import type { ReactNode } from "react";
import AdminSidebar from "@/components/navigation/AdminSidebar";
import AdminMobileHeader from "@/components/navigation/AdminMobileHeader";
import { getRoleEquipe } from "@/lib/admin/permissions";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  // Null sur la page de connexion /admin (non protégée) : pas de menu à montrer.
  const role = await getRoleEquipe();

  return (
    <div className="min-h-screen bg-page pt-[72px] text-ink lg:pt-0 lg:pl-64">
      <AdminMobileHeader role={role} />
      {children}
      <AdminSidebar role={role} />
    </div>
  );
}
