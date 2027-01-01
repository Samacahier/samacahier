import { redirect } from "next/navigation";
import { Store, Activity, Sparkles, CircleOff, Ban, Repeat } from "lucide-react";
import { getAdminKpis, listDernieresInscriptions } from "@/lib/dashboard/admin-queries";
import KpiCard from "@/components/admin/KpiCard";
import InscriptionsChart from "@/components/admin/InscriptionsChart";
import DernieresInscriptionsPanel from "@/components/admin/DernieresInscriptionsPanel";
import DernieresActionsPanel from "@/components/admin/DernieresActionsPanel";
import AutoRefresh from "@/components/admin/AutoRefresh";
import MaintenancePanel from "@/components/admin/MaintenancePanel";
import { getEtatMaintenance } from "@/lib/admin/maintenance";
import { getJoursInactivite } from "@/lib/admin/inactivite";
import { aPermission } from "@/lib/admin/permissions";

const NOMBRE_INSCRIPTIONS = 5;

const nombre = (n: number) => n.toLocaleString("fr-FR");

// Chaque bloc n'est chargé que si le rôle a la permission de la fonction SQL
// qu'il appelle (un Analyste n'a que tableau_bord.voir) : sinon la fonction
// lèverait 42501 et la page entière tomberait.
export default async function AdminVueEnsemblePage() {
  const [voitTableau, voitBoutiques, voitJournalTout, voitJournalSiens, gereEquipe] =
    await Promise.all([
      aPermission("tableau_bord.voir"),
      aPermission("boutiques.voir"),
      aPermission("audit.voir_tout"),
      aPermission("audit.voir_siens"),
      aPermission("equipe.gerer"),
    ]);
  if (!voitTableau) redirect("/admin");
  const voitJournal = voitJournalTout || voitJournalSiens;

  const [kpis, inscriptions, maintenance, jours] = await Promise.all([
    getAdminKpis(),
    voitBoutiques ? listDernieresInscriptions(NOMBRE_INSCRIPTIONS) : Promise.resolve(null),
    getEtatMaintenance(),
    getJoursInactivite(),
  ]);

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-8 lg:max-w-[1440px] lg:px-14 lg:py-12">
      <AutoRefresh />
      <h1 className="text-2xl font-semibold text-ink">Vue d&apos;ensemble</h1>

      {/* Seul equipe.gerer peut basculer la maintenance (RLS) : les autres voient l'état. */}
      {gereEquipe ? (
        <MaintenancePanel etat={maintenance} />
      ) : (
        maintenance.active && (
          <p className="rounded-2xl border border-status-impaye bg-status-impaye-bg p-4 text-sm font-semibold text-ink">
            Le site est en maintenance : les commerçants ne peuvent pas l&apos;utiliser.
          </p>
        )
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <KpiCard
          label="Boutiques inscrites"
          value={nombre(kpis.totalCommercants)}
          Icone={Store}
          fondIcone="bg-[#eae3d8]"
          couleurIcone="text-ink"
        />
        <KpiCard
          label={`Actives (${jours} j)`}
          value={nombre(kpis.actives14j)}
          Icone={Activity}
          fondIcone="bg-status-paye-bg"
          couleurIcone="text-status-paye"
        />
        <KpiCard
          label="Nouvelles (30 j)"
          value={nombre(kpis.nouveaux30j)}
          Icone={Sparkles}
          fondIcone="bg-status-credit-bg"
          couleurIcone="text-status-credit"
        />
        <KpiCard
          label="Jamais vendu"
          value={nombre(kpis.jamaisVendu)}
          Icone={CircleOff}
          fondIcone="bg-status-impaye-bg"
          couleurIcone="text-status-impaye"
        />
        <KpiCard
          label="Suspendues"
          value={nombre(kpis.suspendus)}
          Icone={Ban}
          fondIcone="bg-[#eae3d8]"
          couleurIcone="text-ink"
        />
        <KpiCard
          label="Encore actives ce mois"
          value={kpis.retention === null ? "—" : `${Math.round(kpis.retention * 100)} %`}
          Icone={Repeat}
          fondIcone="bg-status-paye-bg"
          couleurIcone="text-status-paye"
        />
      </div>

      <InscriptionsChart donnees={kpis.inscriptionsParJour} />

      {(inscriptions || voitJournal) && (
        <div className="grid gap-4 lg:grid-cols-2">
          {inscriptions && <DernieresInscriptionsPanel inscriptions={inscriptions} />}
          {voitJournal && <DernieresActionsPanel />}
        </div>
      )}
    </main>
  );
}
