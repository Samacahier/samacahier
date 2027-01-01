"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { BoutiqueListe } from "@/lib/dashboard/admin-queries";
import { libellesStatut, STATUTS_BOUTIQUE, type StatutBoutique } from "@/lib/admin/boutiques";
import CommercantAvatar from "@/components/admin/CommercantAvatar";

type CommercantsTableProps = {
  boutiques: BoutiqueListe[];
  recherche: string;
  statut: StatutBoutique;
  jours: number;
};

const CHAMP = "rounded-xl border border-line bg-card px-3 py-2 text-ink";

function dateCourte(dateIso: string | null): string {
  return dateIso ? new Date(dateIso).toLocaleDateString("fr-FR") : "—";
}

function BadgeStatut({ boutique }: { boutique: BoutiqueListe }) {
  return (
    <span className="flex flex-wrap gap-1">
      <span
        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
          boutique.actif
            ? "bg-status-paye-bg text-status-paye"
            : "bg-status-impaye-bg text-status-impaye"
        }`}
      >
        {boutique.actif ? "Active" : "Suspendue"}
      </span>
      {Number(boutique.nb_ventes) === 0 && (
        <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-ink-muted">
          Jamais vendu
        </span>
      )}
    </span>
  );
}

// Recherche et statut sont pilotés par l'URL (?q=&statut=) : filtre, tri par
// dernière activité et pagination sont faits en base (admin_boutiques), donc
// `boutiques` n'est déjà que la page courante du résultat filtré.
export default function CommercantsTable({ boutiques, recherche, statut, jours }: CommercantsTableProps) {
  const libelles = libellesStatut(jours);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [rechercheLocale, setRechercheLocale] = useState(recherche);

  // Resynchronise l'entrée locale si la recherche change depuis l'URL (ex.
  // navigation arrière) — ajusté pendant le rendu plutôt que dans un effet,
  // conformément au pattern React pour dériver un state d'une prop.
  const [rechercheUrlAffichee, setRechercheUrlAffichee] = useState(recherche);
  if (rechercheUrlAffichee !== recherche) {
    setRechercheUrlAffichee(recherche);
    setRechercheLocale(recherche);
  }

  function naviguer(changements: { q?: string; statut?: StatutBoutique }) {
    const params = new URLSearchParams(searchParams.toString());
    const q = changements.q ?? recherche;
    const s = changements.statut ?? statut;

    if (q) params.set("q", q);
    else params.delete("q");
    if (s !== "tous") params.set("statut", s);
    else params.delete("statut");
    params.delete("page");

    const qs = params.toString();
    router.push(`${pathname}${qs ? `?${qs}` : ""}`);
  }

  // Débounce la recherche texte pour éviter une requête serveur par frappe.
  useEffect(() => {
    if (rechercheLocale === recherche) return;
    const handle = setTimeout(() => naviguer({ q: rechercheLocale }), 300);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rechercheLocale]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          placeholder="Nom de la boutique ou téléphone (77 123 45 67)"
          aria-label="Rechercher une boutique"
          value={rechercheLocale}
          onChange={(event) => setRechercheLocale(event.target.value)}
          className={`min-w-[220px] flex-1 ${CHAMP}`}
        />
        <select
          value={statut}
          aria-label="Statut"
          onChange={(event) => naviguer({ statut: event.target.value as StatutBoutique })}
          className={CHAMP}
        >
          {STATUTS_BOUTIQUE.map((s) => (
            <option key={s} value={s}>
              {libelles[s]}
            </option>
          ))}
        </select>
      </div>

      {boutiques.length === 0 ? (
        <p className="text-sm text-ink-muted">Aucune boutique ne correspond.</p>
      ) : (
        <>
          {/* Mobile/tablette (<1024px) : cartes empilées */}
          <div className="flex flex-col gap-3 lg:hidden">
            {boutiques.map((boutique) => (
              <Link
                key={boutique.id}
                href={`/admin/commercants/${boutique.id}`}
                className="rounded-2xl bg-card p-4"
              >
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <CommercantAvatar logoUrl={null} nom={boutique.nom_commerce} />
                    <span className="font-medium text-ink">{boutique.nom_commerce || "Sans nom"}</span>
                  </div>
                  <BadgeStatut boutique={boutique} />
                </div>
                <div className="text-sm text-ink-muted">
                  Dernière activité : {dateCourte(boutique.derniere_activite)} ·{" "}
                  {Number(boutique.nb_ventes)} vente(s) · {Number(boutique.nb_produits)} produit(s)
                </div>
              </Link>
            ))}
          </div>

          {/* Desktop (≥1024px) : table */}
          <div className="hidden overflow-x-auto rounded-2xl bg-card p-4 lg:block">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line">
                  <th className="py-2 text-ink-muted">Boutique</th>
                  <th className="py-2 text-ink-muted">Téléphone</th>
                  <th className="py-2 text-ink-muted">Statut</th>
                  <th className="py-2 text-ink-muted">Dernière activité</th>
                  <th className="py-2 text-ink-muted">Ventes</th>
                  <th className="py-2 text-ink-muted">Produits</th>
                  <th className="py-2 text-ink-muted">Inscription</th>
                </tr>
              </thead>
              <tbody>
                {boutiques.map((boutique) => (
                  <tr
                    key={boutique.id}
                    onClick={() => router.push(`/admin/commercants/${boutique.id}`)}
                    className="cursor-pointer border-b border-line hover:bg-page"
                  >
                    <td className="py-2">
                      <Link
                        href={`/admin/commercants/${boutique.id}`}
                        className="flex items-center gap-2.5 font-medium text-ink hover:text-accent-dark"
                      >
                        <CommercantAvatar logoUrl={null} nom={boutique.nom_commerce} />
                        {boutique.nom_commerce || "Sans nom"}
                      </Link>
                    </td>
                    <td className="py-2 text-ink-muted">{boutique.telephone_pro ?? "—"}</td>
                    <td className="py-2">
                      <BadgeStatut boutique={boutique} />
                    </td>
                    <td className="py-2 text-ink-muted">{dateCourte(boutique.derniere_activite)}</td>
                    <td className="py-2 text-ink">{Number(boutique.nb_ventes)}</td>
                    <td className="py-2 text-ink">{Number(boutique.nb_produits)}</td>
                    <td className="py-2 text-ink-muted">{dateCourte(boutique.cree_le)}</td>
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
