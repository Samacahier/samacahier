"use client";

import { dateFr } from "@/lib/utils/format";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { facturerVente } from "@/lib/documents/queries";
import Modal from "@/components/ui/Modal";
import VenteForm from "./VenteForm";
import { etatVente } from "@/lib/documents/format";
import RecuModal from "./RecuModal";
import type { RecuData } from "./RecuContent";
import { deleteVente } from "@/lib/ventes/queries";
import type { Client, Commercant, Pack, Stock, Vente, VenteAvecLignes } from "@/types/database";
import { lignesDeVente } from "@/lib/ventes/panier";
import { usePeut } from "@/components/equipe/DroitsProvider";

type VenteListProps = {
  ventes: VenteAvecLignes[];
  produits: Stock[];
  packs: Pack[];
  clients: Client[];
  commercant: Commercant | null;
};

const STATUT_LABELS: Record<Vente["statut"], string> = {
  paye: "Payé",
  credit: "Crédit",
  impaye: "Impayé",
};

const STATUT_BADGE: Record<Vente["statut"], string> = {
  paye: "bg-status-paye-bg text-status-paye",
  credit: "bg-status-credit-bg text-status-credit",
  impaye: "bg-status-impaye-bg text-status-impaye",
};

export default function VenteList({ ventes, produits, packs, clients, commercant }: VenteListProps) {
  const corrige = usePeut()("corriger");
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [recuVente, setRecuVente] = useState<VenteAvecLignes | null>(null);

  const router = useRouter();

  async function handleFacture(id: string) {
    const resultat = await facturerVente(id);
    if (resultat.error) window.alert(resultat.error);
    else router.push(`/documents/${resultat.id}`);
  }

  const venteEnEdition = ventes.find((vente) => vente.id === editingId) ?? null;

  function nomClient(clientId: string | null): string {
    if (!clientId) return "Client comptant";
    return clients.find((client) => client.id === clientId)?.nom ?? "Client comptant";
  }

  function recuDataPour(vente: VenteAvecLignes): RecuData {
    return {
      nomCommerce: commercant?.nom_commerce ?? "Commerce",
      telephone: commercant?.telephone ?? null,
      adresse: commercant?.adresse ?? null,
      activite: commercant?.activite ?? null,
      clientNom: nomClient(vente.client_id),
      clientTelephone: clients.find((client) => client.id === vente.client_id)?.telephone,
      vente,
    };
  }

  const nbArticles = (vente: VenteAvecLignes) =>
    lignesDeVente(vente).reduce((somme, ligne) => somme + ligne.quantite, 0);

  async function handleDelete(id: string) {
    if (!window.confirm("Supprimer cette vente ?")) return;

    setDeletingId(id);
    const { error } = await deleteVente(id);
    setDeletingId(null);
    if (error) window.alert(error);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-ink">Ventes</h1>
        <button
          type="button"
          onClick={() => setShowCreateForm(true)}
          className="rounded-xl bg-accent px-3 py-2 font-medium text-white"
        >
          Nouvelle vente
        </button>
      </div>

      {showCreateForm && (
        <Modal title="Nouvelle vente" onClose={() => setShowCreateForm(false)}>
          <VenteForm
            produits={produits}
            packs={packs}
            clients={clients}
            venteHorsStock={commercant?.vente_hors_stock ?? false}
            onSuccess={(venteCreee) => {
              setShowCreateForm(false);
              setRecuVente(venteCreee);
            }}
            onCancel={() => setShowCreateForm(false)}
          />
        </Modal>
      )}

      {venteEnEdition && (
        <Modal title="Modifier la vente" onClose={() => setEditingId(null)}>
          <VenteForm
            vente={venteEnEdition}
            produits={produits}
            packs={packs}
            clients={clients}
            venteHorsStock={commercant?.vente_hors_stock ?? false}
            onSuccess={() => setEditingId(null)}
            onCancel={() => setEditingId(null)}
          />
        </Modal>
      )}

      {recuVente && (
        <RecuModal
          data={recuDataPour(recuVente)}
          venteId={recuVente.id}
          onClose={() => setRecuVente(null)}
        />
      )}

      {ventes.length === 0 ? (
        <p className="text-sm text-ink-muted">Aucune vente enregistrée.</p>
      ) : (
        <>
          {/* Mobile/tablette (<1024px) : cartes empilées */}
          <div className="flex flex-col gap-3 lg:hidden">
            {ventes.map((vente) => (
              <div key={vente.id} className="rounded-2xl bg-card p-4">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div>
                    <p className="font-medium text-ink">{vente.description}</p>
                    <p className="text-sm text-ink-muted">{dateFr(vente.date_vente)}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${STATUT_BADGE[etatVente(vente).statut]}`}
                  >
                    {STATUT_LABELS[etatVente(vente).statut]}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm text-ink-muted">
                  <span>Qté : {nbArticles(vente)}</span>
                  <span className="font-medium text-ink">
                    {vente.montant_total.toLocaleString("fr-FR")} FCFA
                  </span>
                </div>
                <div className="mt-2 flex gap-3 border-t border-line text-sm">
                  <button type="button" onClick={() => setRecuVente(vente)} className="underline">
                    Reçu
                  </button>
                  <button type="button" onClick={() => handleFacture(vente.id)} className="underline">
                    Facture
                  </button>
                  {corrige && (
                    <button
                      type="button"
                      onClick={() => setEditingId(vente.id)}
                      className="underline"
                    >
                      Modifier
                    </button>
                  )}
                  {corrige && (
                    <button
                      type="button"
                      onClick={() => handleDelete(vente.id)}
                      disabled={deletingId === vente.id}
                      className="text-status-impaye underline disabled:opacity-50"
                    >
                      Supprimer
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop (≥1024px) : table */}
          <div className="hidden overflow-x-auto rounded-2xl bg-card p-4 lg:block">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line">
                <th className="py-2 text-ink-muted">Date</th>
                <th className="py-2 text-ink-muted">Description</th>
                <th className="py-2 text-ink-muted">Qté</th>
                <th className="py-2 text-ink-muted">Total</th>
                <th className="py-2 text-ink-muted">Statut</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {ventes.map((vente) => (
                <tr key={vente.id} className="border-b border-line">
                  <td className="py-2">{dateFr(vente.date_vente)}</td>
                  <td className="py-2">{vente.description}</td>
                  <td className="py-2">{nbArticles(vente)}</td>
                  <td className="py-2">{vente.montant_total.toLocaleString("fr-FR")}</td>
                  <td className="py-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUT_BADGE[etatVente(vente).statut]}`}
                    >
                      {STATUT_LABELS[etatVente(vente).statut]}
                    </span>
                  </td>
                  <td className="py-2">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setRecuVente(vente)}
                        className="underline"
                      >
                        Reçu
                      </button>
                      <button type="button" onClick={() => handleFacture(vente.id)} className="underline">
                        Facture
                      </button>
                      {corrige && (
                        <button
                          type="button"
                          onClick={() => setEditingId(vente.id)}
                          className="underline"
                        >
                          Modifier
                        </button>
                      )}
                      {corrige && (
                        <button
                          type="button"
                          onClick={() => handleDelete(vente.id)}
                          disabled={deletingId === vente.id}
                          className="text-status-impaye underline disabled:opacity-50"
                        >
                          Supprimer
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      )}
    </div>
  );
}
