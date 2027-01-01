"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Modal from "@/components/ui/Modal";
import VenteForm from "@/components/ventes/VenteForm";
import DepenseForm from "@/components/depenses/DepenseForm";
import type { Client, Fournisseur, Pack, Stock } from "@/types/database";
import { usePeut } from "@/components/equipe/DroitsProvider";

type DashboardQuickActionsProps = {
  produits: Stock[];
  packs: Pack[];
  clients: Client[];
  fournisseurs: Fournisseur[];
  venteHorsStock: boolean;
};

export default function DashboardQuickActions({
  produits,
  packs,
  clients,
  fournisseurs,
  venteHorsStock,
}: DashboardQuickActionsProps) {
  const argent = usePeut()("argent");
  const router = useRouter();
  const [modalOuvert, setModalOuvert] = useState<"vente" | "depense" | null>(null);
  const [menuOuvert, setMenuOuvert] = useState(false);

  function handleSuccess() {
    setModalOuvert(null);
    setMenuOuvert(false);
    router.refresh();
  }

  return (
    <>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setModalOuvert("vente")}
          className="flex-1 rounded-xl bg-accent px-3 py-2 font-medium text-white"
        >
          Nouvelle vente
        </button>
        {argent && (
          <button
            type="button"
            onClick={() => setModalOuvert("depense")}
            className="flex-1 rounded-xl bg-secondary px-3 py-2 font-medium text-ink"
          >
            Dépense
          </button>
        )}
      </div>

      <div className="fixed right-4 bottom-20 z-40 flex flex-col items-end gap-2">
        {menuOuvert && (
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                setModalOuvert("vente");
                setMenuOuvert(false);
              }}
              className="rounded-full bg-accent px-4 py-2 text-sm font-medium text-white shadow"
            >
              Nouvelle vente
            </button>
            {argent && (
              <button
                type="button"
                onClick={() => {
                  setModalOuvert("depense");
                  setMenuOuvert(false);
                }}
                className="rounded-full bg-accent px-4 py-2 text-sm font-medium text-white shadow"
              >
                Nouvelle dépense
              </button>
            )}
          </div>
        )}
        <button
          type="button"
          onClick={() => setMenuOuvert((value) => !value)}
          aria-label="Actions rapides"
          className="flex h-14 w-14 items-center justify-center rounded-full bg-accent text-2xl text-white shadow-lg"
        >
          {menuOuvert ? "×" : "+"}
        </button>
      </div>

      {modalOuvert === "vente" && (
        <Modal title="Nouvelle vente" onClose={() => setModalOuvert(null)}>
          <VenteForm
            produits={produits}
            packs={packs}
            clients={clients}
            venteHorsStock={venteHorsStock}
            onSuccess={handleSuccess}
            onCancel={() => setModalOuvert(null)}
          />
        </Modal>
      )}

      {modalOuvert === "depense" && (
        <Modal title="Nouvelle dépense" onClose={() => setModalOuvert(null)}>
          <DepenseForm
            fournisseurs={fournisseurs}
            onSuccess={handleSuccess}
            onCancel={() => setModalOuvert(null)}
          />
        </Modal>
      )}
    </>
  );
}
