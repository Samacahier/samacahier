import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getDocument } from "@/lib/documents/queries";
import { getCommercant } from "@/lib/commercants/queries";
import { listClients } from "@/lib/clients/queries";
import { dateFr, finValidite, montant, paiementFacture } from "@/lib/documents/format";
import ActionsDocument from "@/components/documents/ActionsDocument";
import DocumentImprimable from "@/components/rapports/document/DocumentImprimable";
import { getBoutique } from "@/lib/equipe/boutique";

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const boutique = await getBoutique();
  if (!user) return null;

  const [fiche, commercant, clients] = await Promise.all([getDocument(boutique!.id, id), getCommercant(boutique!.id), listClients(boutique!.id)]);
  if (!fiche) notFound();

  const { document: doc, vente, credit, facture } = fiche;
  const paiement = doc.type === "facture" && !doc.annulee ? paiementFacture(doc.total, vente, credit) : null;
  const validite = finValidite(doc.date_emission, doc.validite_jours);
  const coordonnees = [
    commercant?.activite,
    [commercant?.adresse, commercant?.ville_region].filter(Boolean).join(", "),
    commercant?.telephone_pro ?? commercant?.telephone,
    commercant?.email_pro,
    [commercant?.ninea && `NINEA ${commercant.ninea}`, commercant?.rccm && `RCCM ${commercant.rccm}`].filter(Boolean).join(" · "),
  ].filter(Boolean);

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-8">
      <Link href="/documents" className="flex min-h-12 w-fit items-center gap-1 text-sm text-ink-muted hover:text-ink print:hidden">
        <ArrowLeft className="h-4 w-4" />
        Devis et factures
      </Link>

      <ActionsDocument doc={doc} commercant={commercant} paiement={paiement} facture={facture} clients={clients} />

      <DocumentImprimable id="document-commercial">
        <div className="flex items-start justify-between gap-4">
          <div className="text-[13px]">
            <p className="text-lg font-bold">{commercant?.nom_commerce ?? "Commerce"}</p>
            {coordonnees.map((texte) => (
              <p key={texte}>{texte}</p>
            ))}
          </div>
          {commercant?.logo_url && (
            // eslint-disable-next-line @next/next/no-img-element -- logo du commerçant, imprimé tel quel
            <img src={commercant.logo_url} alt="" className="h-20 max-w-[40%] object-contain" />
          )}
        </div>

        <h1 className="mt-8 text-xl font-bold">
          {doc.type === "devis" ? "Devis" : "Facture"} {doc.numero}
          {doc.annulee && <span className="text-status-impaye"> — Annulée</span>}
        </h1>
        <div className="mt-1 text-[13px]">
          <p>Date : {dateFr(doc.date_emission)}</p>
          {validite && <p>Valable jusqu&apos;au {dateFr(validite)}</p>}
          <p>
            Client : {doc.client_nom}
            {doc.client_telephone && ` — ${doc.client_telephone}`}
          </p>
        </div>

        <ul className="mt-6 divide-y divide-[#e2e2e2] border-y border-[#1a1a1a] text-[13px]">
          {doc.lignes.map((ligne, index) => (
            <li key={index} className="flex justify-between gap-3 py-2">
              <span>
                {ligne.description}
                <span className="block text-[#777]">
                  {ligne.quantite} × {montant(ligne.prix_unitaire)}
                </span>
              </span>
              <span className="shrink-0">{montant(ligne.quantite * ligne.prix_unitaire)}</span>
            </li>
          ))}
        </ul>

        <dl className="mt-3 ml-auto flex max-w-xs flex-col gap-1 text-[13px]">
          {[
            ...(doc.remise > 0 ? [["Sous-total", doc.total + doc.remise], ["Remise", -doc.remise]] : []),
            ["Total", doc.total],
            ...(paiement ? [["Déjà payé", paiement.encaisse], ["Reste à payer", paiement.reste]] : []),
          ].map(([libelle, valeur]) => (
            <div key={libelle} className={`flex justify-between gap-3 ${libelle === "Total" ? "text-base font-bold" : ""}`}>
              <dt>{libelle}</dt>
              <dd>{montant(valeur as number)}</dd>
            </div>
          ))}
        </dl>
        {paiement && <p className="mt-2 text-right text-[13px] font-bold">Paiement : {paiement.libelle}</p>}
        {doc.observations && (
          <div className="mt-6 text-[13px]">
            <p className="font-bold">Observations</p>
            <p className="whitespace-pre-line">{doc.observations}</p>
          </div>
        )}
      </DocumentImprimable>
    </main>
  );
}
