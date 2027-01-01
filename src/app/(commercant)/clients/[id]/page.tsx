import { libelleMode } from "@/lib/caisse/flux";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getFicheClient } from "@/lib/clients/queries";
import { lienRelanceClient, totalDu } from "@/lib/clients/suivi";
import { etatVente } from "@/lib/documents/format";
import CreditsClient from "@/components/clients/CreditsClient";
import { getBoutique } from "@/lib/equipe/boutique";

const fcfa = (montant: number) => `${montant.toLocaleString("fr-FR")} FCFA`;
const jour = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { timeZone: "UTC" });
const STATUTS: Record<string, string> = { paye: "Payé", credit: "À crédit", impaye: "Impayé" };

export default async function FicheClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const boutique = await getBoutique();

  // Le proxy redirige déjà un visiteur non connecté.
  if (!user) return null;

  const fiche = await getFicheClient(boutique!.id, id);
  if (!fiche) notFound();

  const { client, ventes, credits, paiements, nomCommerce, delaiAlerte } = fiche;
  const du = totalDu(credits);
  const relance = lienRelanceClient(client.telephone, client.nom, du, nomCommerce);

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-8">
      <Link href="/clients" className="flex min-h-12 w-fit items-center gap-1 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" />
        Clients
      </Link>

      <div>
        <h1 className="text-2xl font-semibold text-ink">{client.nom}</h1>
        <p className="text-sm text-ink-muted">{client.telephone ?? "Pas de numéro"}</p>
        <p className="mt-3 text-sm text-ink-muted">On me doit</p>
        <p className="text-3xl font-semibold text-ink">{fcfa(du)}</p>
        {relance && (
          <a
            href={relance}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex min-h-12 items-center rounded-xl bg-secondary px-4 font-medium text-ink"
          >
            Relancer sur WhatsApp
          </a>
        )}
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-ink">Crédits en cours</h2>
        <CreditsClient credits={credits} delai={delaiAlerte} aujourdHui={new Date().toISOString().slice(0, 10)} />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-ink">Achats</h2>
        {ventes.length === 0 ? (
          <p className="text-sm text-ink-muted">Aucun achat enregistré.</p>
        ) : (
          <ul className="divide-y divide-line rounded-2xl bg-card px-4">
            {ventes.map((vente) => (
              <li key={vente.id} className="flex justify-between gap-3 py-3">
                <div>
                  <p className="text-ink">
                    {(vente.vente_lignes.length > 0 ? vente.vente_lignes : [vente])
                      .map((l) => `${l.quantite} × ${l.description}`)
                      .join(", ")}
                  </p>
                  <p className="text-sm text-ink-muted">
                    {jour(vente.date_vente)} · {STATUTS[etatVente(vente).statut] ?? vente.statut}
                  </p>
                  {vente.statut !== "paye" && (
                    <p className="text-sm text-ink-muted">
                      Payé {fcfa(etatVente(vente).encaisse)} · Reste {fcfa(etatVente(vente).reste)}
                    </p>
                  )}
                </div>
                <p className="shrink-0 font-medium text-ink">{fcfa(vente.montant_total)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-ink">Paiements de crédits</h2>
        {paiements.length === 0 ? (
          <p className="text-sm text-ink-muted">Aucun paiement daté.</p>
        ) : (
          <ul className="divide-y divide-line rounded-2xl bg-card px-4">
            {paiements.map((paiement, index) => (
              <li key={index} className="flex justify-between gap-3 py-3">
                <p className="text-sm text-ink-muted">
                  {jour(paiement.date_mouvement)}
                  {" · "}
                  {paiement.mode_paiement ? libelleMode(paiement.mode_paiement) : (paiement.motif?.split(" — ")[1] ?? "")}
                </p>
                <p className="font-medium text-ink">{fcfa(paiement.montant)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
