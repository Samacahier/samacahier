import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getDashboardStats, getDernieresOperations } from "@/lib/dashboard/queries";
import { getCommercant } from "@/lib/commercants/queries";
import { listStocks } from "@/lib/stocks/queries";
import { listPacks } from "@/lib/packs/queries";
import { listClients } from "@/lib/clients/queries";
import { listFournisseurs } from "@/lib/fournisseurs/queries";
import { listCreances } from "@/lib/creances/queries";
import { retardsParClient } from "@/lib/clients/suivi";
import AlerteRetards from "@/components/dashboard/AlerteRetards";
import type { DashboardStats } from "@/lib/dashboard/queries";
import HeroSoldeCard from "@/components/dashboard/HeroSoldeCard";
import StatCard from "@/components/dashboard/StatCard";
import AlerteStockBanner from "@/components/dashboard/AlerteStockBanner";
import DernieresOperations from "@/components/dashboard/DernieresOperations";
import DashboardQuickActions from "@/components/dashboard/DashboardQuickActions";
import { getBoutique } from "@/lib/equipe/boutique";
import { peut } from "@/lib/equipe/droits";

const STATS_VIDES: DashboardStats = {
  chiffreAffaires: 0,
  totalVentesNombre: 0,
  encaissements: 0,
  totalDepenses: 0,
  totalCreancesEnCours: 0,
  soldeCaisse: 0,
  soldePoche: 0,
  produitsEnAlerte: [],
};

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const boutique = await getBoutique();

  const [stats, operations, commercant, produits, clients, fournisseurs, credits, packs] = user
    ? await Promise.all([
        getDashboardStats(boutique!.id),
        getDernieresOperations(boutique!.id, 5),
        getCommercant(boutique!.id),
        listStocks(boutique!.id),
        listClients(boutique!.id),
        listFournisseurs(boutique!.id),
        listCreances(boutique!.id),
        listPacks(boutique!.id),
      ])
    : [STATS_VIDES, [], null, [], [], [], [], []];

  const argent = peut(boutique!, "argent");
  const rapports = peut(boutique!, "rapports");
  const devise = commercant?.devise ?? "FCFA";

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 pt-8 pb-24 lg:max-w-[1440px] lg:gap-7 lg:px-14 lg:py-12">
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[2fr_1fr] lg:items-start lg:gap-6">
        {(argent || rapports) && (
          <HeroSoldeCard
            devise={devise}
            soldeCaisse={stats.soldeCaisse}
            soldePoche={stats.soldePoche}
          />
        )}

        <div className="flex flex-col gap-4">
          <AlerteRetards retards={retardsParClient(credits, new Date().toISOString().slice(0, 10), commercant?.delai_alerte_jours)} />
          <AlerteStockBanner produits={stats.produitsEnAlerte} />
          <DashboardQuickActions
            produits={produits}
            packs={packs}
            clients={clients}
            fournisseurs={fournisseurs}
            venteHorsStock={commercant?.vente_hors_stock ?? false}
          />
        </div>
      </div>

      {rapports && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard
            label="Chiffre d'affaires"
            value={`${stats.chiffreAffaires.toLocaleString("fr-FR")} ${devise}`}
            hint={`${stats.totalVentesNombre} vente${stats.totalVentesNombre > 1 ? "s" : ""}`}
          />
          <StatCard
            label="Encaissements"
            value={`${stats.encaissements.toLocaleString("fr-FR")} ${devise}`}
          />
          <StatCard
            label="On me doit"
            value={`${stats.totalCreancesEnCours.toLocaleString("fr-FR")} ${devise}`}
          />
          <StatCard
            label="Dépenses"
            value={`${stats.totalDepenses.toLocaleString("fr-FR")} ${devise}`}
          />
        </div>
      )}

      {(argent || rapports) && (
        <Link href="/rapports/jour" className="flex min-h-12 items-center justify-center rounded-xl border border-line bg-card font-medium text-ink">
          Bilan du jour
        </Link>
      )}

      <DernieresOperations operations={operations} />
    </main>
  );
}
