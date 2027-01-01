"use client";

import { useState } from "react";
import { getComparatifCommercants, type ComparatifCommercant } from "@/lib/rapports/admin-queries";
import { montantOuTiret } from "@/lib/admin/format";

type ComparatifTableProps = {
  lignes: ComparatifCommercant[];
};

// Neutralise les formules de tableur (audit 2026-11-08) : un nom de commerce
// commençant par = + - @ (ou tabulation / retour chariot) serait exécuté comme
// formule par Excel à l'ouverture de l'export (ex. =HYPERLINK vers un site
// tiers). On le préfixe d'une apostrophe pour qu'il reste du texte.
function echapperCsv(valeur: string): string {
  const neutralisee = /^[=+\-@\t\r]/.test(valeur) ? `'${valeur}` : valeur;
  return `"${neutralisee.replace(/"/g, '""')}"`;
}

function telechargerCsv(lignes: ComparatifCommercant[]) {
  const entetes = ["Commerce", "CA du mois (FCFA)", "Nombre de ventes"];
  const corps = lignes.map((ligne) =>
    [echapperCsv(ligne.nomCommerce), ligne.ca ?? "—", ligne.nombreVentes].join(","),
  );
  const csv = [entetes.join(","), ...corps].join("\n");

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = `commercants-${new Date().toISOString().slice(0, 10)}.csv`;
  lien.click();
  URL.revokeObjectURL(url);
}

export default function ComparatifTable({ lignes }: ComparatifTableProps) {
  const [exportEnCours, setExport] = useState(false);

  // L'export porte sur TOUS les commerçants (pas seulement la page affichée
  // à l'écran) : rechargé à la demande plutôt que gardé en mémoire en
  // permanence, pour que le chargement de la page reste borné à PAR_PAGE.
  async function handleExport() {
    setExport(true);
    try {
      const toutesLesLignes = await getComparatifCommercants();
      telechargerCsv(toutesLesLignes);
    } finally {
      setExport(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-ink">Comparatif des commerçants (mois en cours)</h2>
        <button
          type="button"
          onClick={handleExport}
          disabled={exportEnCours}
          className="rounded-xl bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {exportEnCours ? "Export..." : "Exporter en CSV"}
        </button>
      </div>

      {lignes.length === 0 ? (
        <p className="text-sm text-ink-muted">Aucun commerçant.</p>
      ) : (
        <>
          {/* Mobile/tablette (<1024px) : cartes empilées */}
          <div className="flex flex-col gap-3 lg:hidden">
            {lignes.map((ligne) => (
              <div key={ligne.commercantId} className="rounded-2xl bg-card p-4">
                <p className="mb-2 font-medium text-ink">{ligne.nomCommerce || "Sans nom"}</p>
                <div className="flex items-center justify-between text-sm text-ink-muted">
                  <span>CA du mois</span>
                  <span className="font-medium text-ink">{montantOuTiret(ligne.ca)}</span>
                </div>
                <div className="flex items-center justify-between text-sm text-ink-muted">
                  <span>Ventes</span>
                  <span className="font-medium text-ink">{ligne.nombreVentes}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop (≥1024px) : table */}
          <div className="hidden overflow-x-auto rounded-2xl bg-card p-4 lg:block">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line">
                  <th className="py-2 text-ink-muted">Commerce</th>
                  <th className="py-2 text-ink-muted">CA du mois</th>
                  <th className="py-2 text-ink-muted">Ventes</th>
                </tr>
              </thead>
              <tbody>
                {lignes.map((ligne) => (
                  <tr key={ligne.commercantId} className="border-b border-line">
                    <td className="py-2 text-ink">{ligne.nomCommerce || "Sans nom"}</td>
                    <td className="py-2 text-ink">{montantOuTiret(ligne.ca)}</td>
                    <td className="py-2 text-ink">{ligne.nombreVentes}</td>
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
