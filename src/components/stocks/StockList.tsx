"use client";

import { useState } from "react";
import Link from "next/link";
import Modal from "@/components/ui/Modal";
import StockForm from "./StockForm";
import MouvementForm from "./MouvementForm";
import HistoriqueStock from "./HistoriqueStock";
import { enAlerte, etatStock, type EtatStock } from "@/lib/stocks/etat";
import { deleteStock } from "@/lib/stocks/queries";
import type { Fournisseur, Stock } from "@/types/database";
import PhotoProduit from "@/components/stocks/PhotoProduit";
import { usePeut } from "@/components/equipe/DroitsProvider";

type StockListProps = {
  stocks: Stock[];
  fournisseurs: Fournisseur[];
};

const ETATS: Record<EtatStock, { libelle: string; style: string }> = {
  ok: { libelle: "Disponible", style: "bg-status-paye-bg text-status-paye" },
  bas: { libelle: "Faible", style: "bg-status-credit-bg text-status-credit" },
  rupture: { libelle: "Rupture", style: "bg-status-impaye-bg text-status-impaye" },
};

function Etat({ stock }: { stock: Stock }) {
  const { libelle, style } = ETATS[etatStock(stock)];
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${style}`}>{libelle}</span>;
}

type Action = { genre: "reception" | "correction" | "historique"; id: string };

export default function StockList({ stocks, fournisseurs }: StockListProps) {
  const gere = usePeut()("stock");
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [action, setAction] = useState<Action | null>(null);
  const [alertesSeules, setAlertesSeules] = useState(false);

  const nbAlertes = stocks.filter(enAlerte).length;
  // Sans plus aucune alerte, le filtre et ses boutons disparaissent : tout réafficher.
  const affiches = alertesSeules && nbAlertes > 0 ? stocks.filter(enAlerte) : stocks;
  const produitAction = stocks.find((stock) => stock.id === action?.id) ?? null;

  const boutons = (stock: Stock) => (
    <>
      {gere && (
        <button type="button" onClick={() => setAction({ genre: "reception", id: stock.id })} className="min-h-12 font-semibold text-accent-dark underline">
          Réapprovisionner
        </button>
      )}
      {gere && (
        <button type="button" onClick={() => setAction({ genre: "correction", id: stock.id })} className="min-h-12 underline">
          Cassé / recompter
        </button>
      )}
      <button type="button" onClick={() => setAction({ genre: "historique", id: stock.id })} className="min-h-12 underline">
        Historique
      </button>
      {gere && (
        <button type="button" onClick={() => setEditingId(stock.id)} className="min-h-12 underline">
          Modifier
        </button>
      )}
      {gere && (
        <button
          type="button"
          onClick={() => handleDelete(stock.id)}
          disabled={deletingId === stock.id}
          className="min-h-12 text-status-impaye underline disabled:opacity-50"
        >
          Supprimer
        </button>
      )}
    </>
  );

  const stockEnEdition = stocks.find((stock) => stock.id === editingId) ?? null;

  const nomFournisseur = (id: string | null) =>
    fournisseurs.find((fournisseur) => fournisseur.id === id)?.nom ?? "—";

  async function handleDelete(id: string) {
    if (!window.confirm("Supprimer cet article ?")) return;

    setDeletingId(id);
    await deleteStock(id);
    setDeletingId(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-ink">Produits</h1>
        {gere && (
          <Link href="/stocks/packs" className="ml-auto mr-3 flex min-h-12 items-center font-medium text-accent-dark underline">
            Packs
          </Link>
        )}
        {gere && (
          <button
            type="button"
            onClick={() => setShowCreateForm(true)}
            className="rounded-xl bg-accent px-3 py-2 font-medium text-white"
          >
            Nouveau produit
          </button>
        )}
      </div>

      {showCreateForm && (
        <Modal title="Nouveau produit" onClose={() => setShowCreateForm(false)}>
          <StockForm
            fournisseurs={fournisseurs}
            onSuccess={() => setShowCreateForm(false)}
            onCancel={() => setShowCreateForm(false)}
          />
        </Modal>
      )}

      {stockEnEdition && (
        <Modal title="Modifier le produit" onClose={() => setEditingId(null)}>
          <StockForm
            stock={stockEnEdition}
            fournisseurs={fournisseurs}
            onSuccess={() => setEditingId(null)}
            onCancel={() => setEditingId(null)}
          />
        </Modal>
      )}

      {produitAction && action && action.genre !== "historique" && (
        <Modal
          title={action.genre === "reception" ? "Réapprovisionner" : "Corriger le stock"}
          onClose={() => setAction(null)}
        >
          <MouvementForm
            mode={action.genre}
            produit={produitAction}
            fournisseurs={fournisseurs}
            onFini={() => setAction(null)}
          />
        </Modal>
      )}

      {produitAction && action?.genre === "historique" && (
        <Modal title={`Historique — ${produitAction.nom_article}`} onClose={() => setAction(null)}>
          <HistoriqueStock produit={produitAction} />
        </Modal>
      )}

      {nbAlertes > 0 && (
        <div className="flex gap-2">
          {[false, true].map((alertes) => (
            <button
              key={String(alertes)}
              type="button"
              onClick={() => setAlertesSeules(alertes)}
              aria-pressed={alertesSeules === alertes}
              className={`min-h-12 rounded-xl border px-4 ${
                alertesSeules === alertes ? "border-accent bg-accent text-white" : "border-line bg-card text-ink"
              }`}
            >
              {alertes ? `Alertes (${nbAlertes})` : "Tous"}
            </button>
          ))}
        </div>
      )}

      {stocks.length === 0 ? (
        <p className="text-sm text-ink-muted">Aucun produit enregistré.</p>
      ) : (
        <>
          {/* Mobile/tablette (<1024px) : cartes empilées */}
          <div className="flex flex-col gap-3 lg:hidden">
            {affiches.map((stock) => (
              <div key={stock.id} className="rounded-2xl bg-card p-4">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <PhotoProduit url={stock.photo_url} nom={stock.nom_article} taille="md" />
                    <div>
                      <p className="font-medium text-ink">{stock.nom_article}</p>
                      <p className="text-sm text-ink-muted">
                        {[stock.code_produit, stock.categorie].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                  </div>
                  <span className="flex shrink-0 flex-col items-end gap-1 text-sm font-medium text-ink">
                    {stock.quantite} {stock.unite === "unité" && stock.quantite > 1 ? "unités" : stock.unite}
                    <Etat stock={stock} />
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-muted">
                  {gere && <span>Achat : {stock.prix_achat?.toLocaleString("fr-FR") ?? "—"} FCFA</span>}
                  <span>Seuil : {stock.seuil_alerte}</span>
                  <span>Vente : {stock.prix_vente?.toLocaleString("fr-FR") ?? "—"} FCFA</span>
                  {stock.fournisseur_id && <span>{nomFournisseur(stock.fournisseur_id)}</span>}
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 border-t border-line pt-1 text-sm">
                  {boutons(stock)}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop (≥1024px) : table */}
          <div className="hidden overflow-x-auto rounded-2xl bg-card p-4 lg:block">
          <table className="w-full text-left text-sm [&_td]:px-2 [&_th]:px-2">
            <thead>
              <tr className="border-b border-line">
                <th className="py-2 text-ink-muted">Produit</th>
                <th className="py-2 text-ink-muted">Quantité</th>
                <th className="py-2 text-ink-muted">Seuil</th>
                <th className="py-2 text-ink-muted">Prix achat</th>
                <th className="py-2 text-ink-muted">Prix vente</th>
                <th className="py-2 text-ink-muted">Fournisseur</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {affiches.map((stock) => (
                <tr key={stock.id} className="group border-b border-line">
                  <td className="py-2">
                    <span className="flex items-center gap-3">
                      <PhotoProduit url={stock.photo_url} nom={stock.nom_article} />
                      <span>
                        {stock.nom_article}
                        <span className="block text-xs text-ink-muted">
                          {[stock.code_produit, stock.categorie].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                    </span>
                  </td>
                  <td className="py-2">
                    <span className="flex items-center gap-2 whitespace-nowrap">
                      {stock.quantite} {stock.unite === "unité" && stock.quantite > 1 ? "unités" : stock.unite}
                      <Etat stock={stock} />
                    </span>
                  </td>
                  <td className="py-2">{stock.seuil_alerte}</td>
                  <td className="py-2">
                    {gere ? (stock.prix_achat?.toLocaleString("fr-FR") ?? "—") : "—"}
                  </td>
                  <td className="py-2">
                    {stock.prix_vente?.toLocaleString("fr-FR") ?? "—"}
                  </td>
                  <td className="py-2">{nomFournisseur(stock.fournisseur_id)}</td>
                  <td className="py-2">
                    <div className="flex flex-wrap justify-end gap-x-3 [&>button]:min-h-8">{boutons(stock)}</div>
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
