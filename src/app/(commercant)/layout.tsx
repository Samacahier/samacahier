import type { ReactNode } from "react";
import MoyensProvider from "@/components/parametres/MoyensProvider";
import BottomNav from "@/components/navigation/BottomNav";
import Sidebar from "@/components/navigation/Sidebar";
import MobileHeader from "@/components/navigation/MobileHeader";
import { createClient } from "@/lib/supabase/server";
import { getCommercant } from "@/lib/commercants/queries";
import DroitsProvider from "@/components/equipe/DroitsProvider";
import { getBoutique } from "@/lib/equipe/boutique";
import { emailAffichable } from "@/lib/equipe/droits";

export default async function CommercantLayout({ children }: { children: ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const boutique = await getBoutique();
  const commercant = user ? await getCommercant(boutique!.id) : null;

  return (
    <DroitsProvider boutique={boutique}>
    <MoyensProvider actifs={commercant?.moyens_paiement}>
    <div className="min-h-screen bg-page pt-[72px] pb-16 text-ink lg:pt-0 lg:pb-0 lg:pl-64">
      <MobileHeader nomCommerce={commercant?.nom_commerce ?? ""} email={emailAffichable(user?.email)} />
      {children}
      <BottomNav />
      <Sidebar />
    </div>
    </MoyensProvider>
    </DroitsProvider>
  );
}
