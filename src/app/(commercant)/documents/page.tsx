import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { listDocuments } from "@/lib/documents/queries";
import { dateFr, montant } from "@/lib/documents/format";
import { getBoutique } from "@/lib/equipe/boutique";

export default async function DocumentsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const boutique = await getBoutique();

  // Le proxy redirige déjà un visiteur non connecté.
  if (!user) return null;
  const documents = await listDocuments(boutique!.id);

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-8">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-ink">Devis et factures</h1>
        <Link href="/documents/nouveau" className="flex min-h-12 items-center rounded-xl bg-accent px-4 font-medium text-white">
          Nouveau devis
        </Link>
      </div>
      <p className="text-sm text-ink-muted">Pour une facture, touchez « Facture » sur une vente ou transformez un devis.</p>

      {documents.length === 0 ? (
        <p className="text-sm text-ink-muted">Aucun document.</p>
      ) : (
        <ul className="divide-y divide-line rounded-2xl bg-card px-4">
          {documents.map((doc) => (
            <li key={doc.id}>
              <Link href={`/documents/${doc.id}`} className="flex min-h-12 items-center justify-between gap-3 py-3">
                <span>
                  <span className="block font-medium text-ink underline">{doc.numero}</span>
                  <span className="text-sm text-ink-muted">
                    {dateFr(doc.date_emission)} · {doc.client_nom}
                    {doc.annulee && <span className="text-status-impaye"> · Annulée</span>}
                  </span>
                </span>
                <span className="shrink-0 font-medium text-ink">{montant(doc.total)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
