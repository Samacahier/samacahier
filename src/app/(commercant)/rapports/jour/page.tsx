import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getCommercant } from "@/lib/commercants/queries";
import { getJournee } from "@/lib/cloture/queries";
import { texteBilan } from "@/lib/cloture/bilan";
import { libelleMode } from "@/lib/caisse/flux";
import PrintButton from "@/components/ui/PrintButton";
import ComptageCaisse from "@/components/cloture/ComptageCaisse";
import PartagerBilan from "@/components/cloture/PartagerBilan";
import DocumentImprimable from "@/components/rapports/document/DocumentImprimable";
import DocumentEntete from "@/components/rapports/document/DocumentEntete";
import DocumentTitre from "@/components/rapports/document/DocumentTitre";
import DocumentStatsGrid from "@/components/rapports/document/DocumentStatsGrid";
import DocumentPied from "@/components/rapports/document/DocumentPied";
import { getBoutique } from "@/lib/equipe/boutique";
import { peut } from "@/lib/equipe/droits";

const fcfa = (montant: number) => `${montant.toLocaleString("fr-FR")} FCFA`;

export default async function BilanDuJourPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { date } = await searchParams;
  const aujourdHui = new Date().toISOString().slice(0, 10);
  const jour = date && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && date <= aujourdHui ? date : aujourdHui;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const boutique = await getBoutique();

  // Le proxy redirige déjà un visiteur non connecté.
  if (!user) return null;

  const [{ bilan, especes, cloture }, commercant] = await Promise.all([getJournee(boutique!.id, jour), getCommercant(boutique!.id)]);
  const nomCommerce = commercant?.nom_commerce ?? "Commerce";

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-5 px-4 py-8">
      <Link href="/rapports" className="flex min-h-12 w-fit items-center gap-1 text-sm text-ink-muted hover:text-ink print:hidden">
        <ArrowLeft className="h-4 w-4" />
        Rapports
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <h1 className="text-2xl font-semibold text-ink">Bilan du jour</h1>
        <div className="flex gap-2">
          <PartagerBilan texte={texteBilan(nomCommerce, jour, bilan)} />
          <PrintButton />
        </div>
      </div>

      <form key={jour} method="get" className="flex items-end gap-2 print:hidden">
        <label className="flex flex-1 flex-col gap-1 text-sm text-ink-muted">
          Jour
          <input type="date" name="date" required max={aujourdHui} defaultValue={jour} className="min-h-12 rounded-xl border border-line bg-card px-3 text-ink" />
        </label>
        <button type="submit" className="min-h-12 rounded-xl bg-secondary px-4 font-medium text-ink">
          Voir
        </button>
      </form>

      <div className="print:hidden">
        {peut(boutique!, "argent") && <ComptageCaisse key={jour} jour={jour} especes={especes} cloture={cloture} />}
      </div>

      <DocumentImprimable id="bilan-jour-imprimable">
        <DocumentEntete
          nomCommerce={nomCommerce}
          activite={commercant?.activite ?? null}
          ville={commercant?.ville_region ?? null}
          telephone={commercant?.telephone ?? null}
          genereLe={new Date()}
        />
        <DocumentTitre titre="Bilan du jour" sousTitre={jour.split("-").reverse().join("/")} />
        <DocumentStatsGrid
          stats={[
            { label: "Ventes", valeur: String(bilan.nombreVentes) },
            { label: "Total des ventes", valeur: fcfa(bilan.totalVentes) },
            { label: "Encaissé", valeur: fcfa(bilan.encaisse) },
            { label: "À crédit", valeur: fcfa(bilan.aCredit) },
            { label: "Dépensé", valeur: fcfa(bilan.depenses) },
            { label: "Argent entré", valeur: fcfa(bilan.entrees) },
            { label: "Argent sorti", valeur: fcfa(bilan.sorties) },
            { label: "En caisse le soir", valeur: fcfa(bilan.soldeCaisse) },
            { label: `Crédits du jour (${bilan.creditsDuJour.nombre})`, valeur: fcfa(bilan.creditsDuJour.montant) },
          ]}
        />
        <DocumentStatsGrid
          stats={Object.keys(bilan.soldes)
            .filter((mode) => bilan.soldes[mode] !== 0)
            .map((mode) => ({ label: `Caisse — ${libelleMode(mode)}`, valeur: fcfa(bilan.soldes[mode]) }))}
        />
        {cloture && (
          <p className="mb-[28px] text-[13px] text-[#1a1a1a]">
            Espèces comptées : {fcfa(cloture.compte)} · attendues : {fcfa(cloture.attendu)}
          </p>
        )}
        <DocumentPied />
      </DocumentImprimable>
    </main>
  );
}
