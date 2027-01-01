"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { BoutiqueListe } from "@/lib/dashboard/admin-queries";
import CommercantToggleActif from "@/components/admin/CommercantToggleActif";
import CommercantCodeApp from "@/components/admin/CommercantCodeApp";

type UtilisateursTableProps = {
  comptes: BoutiqueListe[];
  recherche: string;
  // Confort d'affichage : le serveur revérifie chaque action.
  peutSuspendre: boolean;
  peutReinitialiser: boolean;
};

function dateCourte(dateIso: string | null): string {
  return dateIso ? new Date(dateIso).toLocaleDateString("fr-FR") : "—";
}

export default function UtilisateursTable({
  comptes,
  recherche,
  peutSuspendre,
  peutReinitialiser,
}: UtilisateursTableProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [rechercheLocale, setRechercheLocale] = useState(recherche);
  const [rechercheUrlAffichee, setRechercheUrlAffichee] = useState(recherche);
  if (rechercheUrlAffichee !== recherche) {
    setRechercheUrlAffichee(recherche);
    setRechercheLocale(recherche);
  }
  // Un seul panneau d'actions ouvert à la fois (un seul formulaire de motif dans la page).
  const [ouvert, setOuvert] = useState<string | null>(null);

  useEffect(() => {
    if (rechercheLocale === recherche) return;
    const handle = setTimeout(() => {
      const params = new URLSearchParams(searchParams.toString());
      if (rechercheLocale) params.set("q", rechercheLocale);
      else params.delete("q");
      params.delete("page");
      const qs = params.toString();
      router.push(`${pathname}${qs ? `?${qs}` : ""}`);
    }, 300);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rechercheLocale]);

  const aDesActions = peutSuspendre || peutReinitialiser;

  return (
    <div className="flex flex-col gap-4">
      <input
        type="search"
        placeholder="Nom de la boutique ou téléphone (77 123 45 67)"
        aria-label="Rechercher un compte"
        value={rechercheLocale}
        onChange={(event) => setRechercheLocale(event.target.value)}
        className="rounded-xl border border-line bg-card px-3 py-2 text-ink"
      />

      {comptes.length === 0 ? (
        <p className="text-sm text-ink-muted">Aucun compte ne correspond.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {comptes.map((compte) => {
            const panneauOuvert = ouvert === compte.id;
            return (
              <li key={compte.id} className="flex flex-col gap-3 rounded-2xl bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <Link
                      href={`/admin/commercants/${compte.id}`}
                      className="lien-tactile font-medium text-ink hover:text-accent-dark"
                    >
                      {compte.nom_commerce || "Sans nom"}
                    </Link>
                    <span className="text-sm text-ink-muted">{compte.telephone_pro ?? "—"}</span>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      compte.actif
                        ? "bg-status-paye-bg text-status-paye"
                        : "bg-status-impaye-bg text-status-impaye"
                    }`}
                  >
                    {compte.actif ? "Active" : "Suspendue"}
                  </span>
                </div>
                <div className="text-sm text-ink-muted">
                  Dernière activité : {dateCourte(compte.derniere_activite)} ·{" "}
                  {Number(compte.nb_ventes)} vente(s) · {Number(compte.nb_produits)} produit(s)
                </div>
                {aDesActions && (
                  <div className="flex flex-col gap-3">
                    <button
                      type="button"
                      aria-expanded={panneauOuvert}
                      onClick={() => setOuvert(panneauOuvert ? null : compte.id)}
                      className="self-start rounded-xl border border-line px-4 py-2 text-sm font-medium text-ink"
                    >
                      {panneauOuvert ? "Fermer les actions" : "Actions"}
                    </button>
                    {panneauOuvert && (
                      <div className="flex flex-col gap-4">
                        {peutSuspendre && (
                          <CommercantToggleActif commercantId={compte.id} actif={compte.actif} />
                        )}
                        {peutReinitialiser && <CommercantCodeApp commercantId={compte.id} />}
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
