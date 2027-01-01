"use client";

import { useState } from "react";
import Link from "next/link";
import ClientForm from "./ClientForm";
import { deleteClient } from "@/lib/clients/queries";
import type { Client } from "@/types/database";
import { usePeut } from "@/components/equipe/DroitsProvider";

type ClientListProps = {
  clients: Client[];
  // Ce que chaque client doit, par identifiant.
  dus: Record<string, number>;
};

export default function ClientList({ clients: tous, dus }: ClientListProps) {
  const corrige = usePeut()("corriger");
  const [detteSeule, setDetteSeule] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const debiteurs = tous.filter((c) => dus[c.id] > 0).sort((a, b) => dus[b.id] - dus[a.id]);
  const clients = detteSeule && debiteurs.length > 0 ? debiteurs : tous;
  const doit = (id: string) => (dus[id] > 0 ? `${dus[id].toLocaleString("fr-FR")} FCFA` : "—");

  async function handleDelete(id: string) {
    if (!window.confirm("Supprimer ce client ?")) return;

    setDeletingId(id);
    await deleteClient(id);
    setDeletingId(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-ink">Clients</h1>
        <button
          type="button"
          onClick={() => setShowCreateForm((value) => !value)}
          className="rounded-xl bg-accent px-3 py-2 font-medium text-white"
        >
          {showCreateForm ? "Fermer" : "Nouveau client"}
        </button>
      </div>

      {showCreateForm && (
        <ClientForm
          onSuccess={() => setShowCreateForm(false)}
          onCancel={() => setShowCreateForm(false)}
        />
      )}

      {debiteurs.length > 0 && (
        <div className="flex gap-2">
          {[false, true].map((seule) => (
            <button
              key={String(seule)}
              type="button"
              onClick={() => setDetteSeule(seule)}
              aria-pressed={detteSeule === seule}
              className={`min-h-12 rounded-xl border px-4 font-medium ${
                detteSeule === seule ? "border-accent bg-accent text-white" : "border-line bg-card text-ink"
              }`}
            >
              {seule ? `On me doit (${debiteurs.length})` : "Tous"}
            </button>
          ))}
        </div>
      )}

      {clients.length === 0 ? (
        <p className="text-sm text-ink-muted">Aucun client enregistré.</p>
      ) : (
        <>
          {/* Mobile/tablette (<1024px) : cartes empilées */}
          <div className="flex flex-col gap-3 lg:hidden">
            {clients.map((client) =>
              editingId === client.id ? (
                <ClientForm
                  key={client.id}
                  client={client}
                  onSuccess={() => setEditingId(null)}
                  onCancel={() => setEditingId(null)}
                />
              ) : (
                <div key={client.id} className="rounded-2xl bg-card p-4">
                  <Link href={`/clients/${client.id}`} className="flex min-h-12 items-center justify-between gap-3">
                    <span>
                      <span className="block font-medium text-ink underline">{client.nom}</span>
                      {client.telephone && <span className="text-sm text-ink-muted">{client.telephone}</span>}
                    </span>
                    {dus[client.id] > 0 && (
                      <span className="text-right text-sm font-semibold text-status-impaye">
                        Doit {doit(client.id)}
                      </span>
                    )}
                  </Link>
                  <div className="mt-2 flex gap-3 border-t border-line text-sm">
                    <button
                      type="button"
                      onClick={() => setEditingId(client.id)}
                      className="underline"
                    >
                      Modifier
                    </button>
                    {corrige && (
                      <button
                        type="button"
                        onClick={() => handleDelete(client.id)}
                        disabled={deletingId === client.id}
                        className="text-status-impaye underline disabled:opacity-50"
                      >
                        Supprimer
                      </button>
                    )}
                  </div>
                </div>
              ),
            )}
          </div>

          {/* Desktop (≥1024px) : table */}
          <div className="hidden overflow-x-auto rounded-2xl bg-card p-4 lg:block">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line">
                <th className="py-2 text-ink-muted">Nom</th>
                <th className="py-2 text-ink-muted">Téléphone</th>
                <th className="py-2 text-ink-muted">On me doit</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {clients.map((client) =>
                editingId === client.id ? (
                  <tr key={client.id}>
                    <td colSpan={4} className="py-2">
                      <ClientForm
                        client={client}
                        onSuccess={() => setEditingId(null)}
                        onCancel={() => setEditingId(null)}
                      />
                    </td>
                  </tr>
                ) : (
                  <tr key={client.id} className="group border-b border-line">
                    <td className="py-2">
                      <Link href={`/clients/${client.id}`} className="underline">{client.nom}</Link>
                    </td>
                    <td className="py-2">{client.telephone ?? "—"}</td>
                    <td className="py-2">{doit(client.id)}</td>
                    <td className="py-2">
                      <div className="flex gap-2 lg:opacity-0 lg:transition-opacity lg:group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={() => setEditingId(client.id)}
                          className="underline"
                        >
                          Modifier
                        </button>
                        {corrige && (
                          <button
                            type="button"
                            onClick={() => handleDelete(client.id)}
                            disabled={deletingId === client.id}
                            className="text-status-impaye underline disabled:opacity-50"
                          >
                            Supprimer
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
          </div>
        </>
      )}
    </div>
  );
}
