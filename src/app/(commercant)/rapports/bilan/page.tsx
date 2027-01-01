import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getCommercant } from "@/lib/commercants/queries";
import { getRapport } from "@/lib/rapports/queries";
import PrintButton from "@/components/ui/PrintButton";
import DocumentImprimable from "@/components/rapports/document/DocumentImprimable";
import DocumentEntete from "@/components/rapports/document/DocumentEntete";
import DocumentTitre from "@/components/rapports/document/DocumentTitre";
import DocumentPied from "@/components/rapports/document/DocumentPied";
import ContenuRapport from "@/components/rapports/ContenuRapport";
import { getBoutique } from "@/lib/equipe/boutique";

type BilanMensuelPageProps = {
  searchParams: Promise<{ mois?: string }>;
};

function moisEnCoursParDefaut(): string {
  return new Date().toISOString().slice(0, 7);
}

// Bornes [1er jour, dernier jour] du mois "YYYY-MM" donné.
function bornesDuMois(mois: string) {
  const [annee, moisNumero] = mois.split("-").map(Number);
  const debut = new Date(Date.UTC(annee, moisNumero - 1, 1)).toISOString().slice(0, 10);
  const fin = new Date(Date.UTC(annee, moisNumero, 0)).toISOString().slice(0, 10);
  return { debut, fin };
}

function formaterMoisLabel(mois: string): string {
  const [annee, moisNumero] = mois.split("-").map(Number);
  const label = new Date(Date.UTC(annee, moisNumero - 1, 1)).toLocaleDateString("fr-FR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export default async function BilanMensuelPage({ searchParams }: BilanMensuelPageProps) {
  const params = await searchParams;
  const mois = params.mois ?? moisEnCoursParDefaut();
  const { debut, fin } = bornesDuMois(mois);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const boutique = await getBoutique();

  // Le proxy redirige déjà un visiteur non connecté.
  if (!user) return null;

  const [rapport, commercant] = await Promise.all([getRapport(boutique!.id, debut, fin), getCommercant(boutique!.id)]);

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-8">
      <Link
        href="/rapports"
        className="flex min-h-12 w-fit items-center gap-1 text-sm text-ink-muted lg:min-h-0 hover:text-ink print:hidden"
      >
        <ArrowLeft className="h-4 w-4" />
        Retour
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <h1 className="text-2xl font-semibold text-ink">Bilan mensuel</h1>
        <PrintButton />
      </div>

      <DocumentImprimable id="bilan-imprimable">
        <DocumentEntete
          nomCommerce={commercant?.nom_commerce ?? "Commerce"}
          activite={commercant?.activite ?? null}
          ville={commercant?.ville_region ?? null}
          telephone={commercant?.telephone ?? null}
          genereLe={new Date()}
        />

        <DocumentTitre titre="Bilan mensuel" sousTitre={`Période : ${formaterMoisLabel(mois)}`} />

        <ContenuRapport rapport={rapport} />

        <DocumentPied />
      </DocumentImprimable>
    </div>
  );
}
