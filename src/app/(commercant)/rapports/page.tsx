import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCommercant } from "@/lib/commercants/queries";
import { getRapport } from "@/lib/rapports/queries";
import { periode } from "@/lib/rapports/indicateurs";
import PrintButton from "@/components/ui/PrintButton";
import BilanMensuelCard from "@/components/rapports/BilanMensuelCard";
import ContenuRapport from "@/components/rapports/ContenuRapport";
import DocumentImprimable from "@/components/rapports/document/DocumentImprimable";
import DocumentEntete from "@/components/rapports/document/DocumentEntete";
import DocumentTitre from "@/components/rapports/document/DocumentTitre";
import DocumentPied from "@/components/rapports/document/DocumentPied";
import { getBoutique } from "@/lib/equipe/boutique";

type RapportsPageProps = {
  searchParams: Promise<{ p?: string; debut?: string; fin?: string }>;
};

const PERIODES = [
  { cle: "jour", libelle: "Aujourd'hui" },
  { cle: "semaine", libelle: "Cette semaine" },
  { cle: "mois", libelle: "Ce mois" },
  { cle: "tout", libelle: "Depuis le début" },
];

function formaterDateFr(dateIso: string): string {
  const [annee, mois, jour] = dateIso.split("-");
  return `${jour}/${mois}/${annee}`;
}

export default async function RapportsPage({ searchParams }: RapportsPageProps) {
  const params = await searchParams;
  const aujourdHui = new Date().toISOString().slice(0, 10);
  const { cle, debut, fin } = periode(params.p, aujourdHui, params.debut, params.fin);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const boutique = await getBoutique();

  // Le proxy redirige déjà un visiteur non connecté.
  if (!user) return null;

  const [rapport, commercant] = await Promise.all([getRapport(boutique!.id, debut, fin), getCommercant(boutique!.id)]);

  const sousTitre =
    cle === "tout"
      ? `Depuis le début, au ${formaterDateFr(fin)}`
      : `Du ${formaterDateFr(debut)} au ${formaterDateFr(fin)}`;

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-8 lg:max-w-[1440px] lg:px-14 lg:py-12">
      <div className="flex items-center justify-between print:hidden">
        <h1 className="text-2xl font-semibold text-ink">Rapport</h1>
        <PrintButton />
      </div>

      <Link href="/rapports/jour" className="flex min-h-12 items-center justify-center rounded-xl border border-line bg-card font-medium text-ink print:hidden">
        Bilan du jour
      </Link>

      <nav aria-label="Période" className="grid grid-cols-2 gap-2 sm:grid-cols-4 print:hidden">
        {PERIODES.map((option) => (
          <Link
            key={option.cle}
            href={`/rapports?p=${option.cle}`}
            aria-current={cle === option.cle ? "page" : undefined}
            className={`flex min-h-12 items-center justify-center rounded-xl border px-3 text-center font-medium ${
              cle === option.cle ? "border-accent bg-accent text-white" : "border-line bg-card text-ink"
            }`}
          >
            {option.libelle}
          </Link>
        ))}
      </nav>

      <form key={`${debut}-${fin}`} method="get" className="flex flex-wrap items-end gap-3 print:hidden">
        <label className="flex flex-col gap-1 text-sm text-ink-muted">
          Du
          <input type="date" name="debut" required defaultValue={debut} className="min-h-12 rounded-xl border border-line bg-card px-3 text-ink" />
        </label>
        <label className="flex flex-col gap-1 text-sm text-ink-muted">
          Au
          <input type="date" name="fin" required defaultValue={fin} className="min-h-12 rounded-xl border border-line bg-card px-3 text-ink" />
        </label>
        <button type="submit" className="min-h-12 rounded-xl bg-secondary px-4 font-medium text-ink">
          Afficher ces dates
        </button>
      </form>

      <DocumentImprimable id="rapport-imprimable">
        <DocumentEntete
          nomCommerce={commercant?.nom_commerce ?? "Commerce"}
          activite={commercant?.activite ?? null}
          ville={commercant?.ville_region ?? null}
          telephone={commercant?.telephone ?? null}
          genereLe={new Date()}
        />
        <DocumentTitre titre="Rapport de période" sousTitre={sousTitre} />
        <ContenuRapport rapport={rapport} />
        <DocumentPied />
      </DocumentImprimable>

      <div className="print:hidden">
        <BilanMensuelCard moisParDefaut={aujourdHui.slice(0, 7)} />
      </div>
    </main>
  );
}
