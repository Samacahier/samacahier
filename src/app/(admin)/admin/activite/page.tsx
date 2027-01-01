import Link from "next/link";
import { Activity, Download, MoonStar, ShoppingCart, Users } from "lucide-react";
import KpiCard from "@/components/admin/KpiCard";
import Pagination from "@/components/admin/Pagination";
import SeuilInactivite from "@/components/admin/SeuilInactivite";
import { getJoursInactivite } from "@/lib/admin/inactivite";
import { aPermission } from "@/lib/admin/permissions";
import {
  FILTRES_ACTIVITE,
  dateCourte,
  getCompteursActivite,
  joursDepuis,
  lireFiltre,
  listActivite,
  type ActiviteFiltre,
} from "@/lib/admin/activite";

const PAR_PAGE = 25;

type SearchParams = { filtre?: string; q?: string; page?: string };

function lien(filtre: ActiviteFiltre, q: string | undefined, page = 1, base = "/admin/activite") {
  const params = new URLSearchParams();
  if (filtre !== "inactifs") params.set("filtre", filtre);
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return `${base}${qs ? `?${qs}` : ""}`;
}

// Lien WhatsApp de relance (numéros sénégalais à 9 chiffres complétés par 221).
function lienWhatsApp(telephone: string | null): string | null {
  const chiffres = telephone?.replace(/\D/g, "") ?? "";
  if (chiffres.length < 9) return null;
  const numero = chiffres.length === 9 ? `221${chiffres}` : chiffres;
  return `https://wa.me/${numero}`;
}

export default async function AdminActivitePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const filtre = lireFiltre(params.filtre);
  const q = params.q?.trim() || undefined;
  const page = Math.max(1, Number(params.page) || 1);

  const [compteurs, jours_inactivite, gereEquipe, { lignes, total, autorise }] = await Promise.all([
    getCompteursActivite(),
    getJoursInactivite(),
    aPermission("equipe.gerer"),
    listActivite({ filtre, recherche: q, limite: PAR_PAGE, decalage: (page - 1) * PAR_PAGE }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAR_PAGE));
  const nombreParFiltre: Record<ActiviteFiltre, number> = {
    inactifs: compteurs.inactifs,
    jamais_vendu: compteurs.jamais_vendu,
    actifs: compteurs.actifs,
    tous: compteurs.total,
  };

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 lg:max-w-[1440px] lg:px-14 lg:py-12">
      <div>
        <h1 className="text-2xl font-semibold text-ink">Suivi d&apos;activité</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Inactif = aucune vente, dépense ni mouvement de caisse depuis {jours_inactivite} jour{jours_inactivite > 1 ? "s" : ""}.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Commerçants" value={String(compteurs.total)} Icone={Users} fondIcone="bg-secondary" couleurIcone="text-ink" />
        <KpiCard label="Actifs" value={String(compteurs.actifs)} Icone={Activity} fondIcone="bg-status-paye-bg" couleurIcone="text-status-paye" />
        <KpiCard label={`Inactifs (${jours_inactivite} j)`} value={String(compteurs.inactifs)} Icone={MoonStar} fondIcone="bg-status-impaye-bg" couleurIcone="text-status-impaye" />
        <KpiCard label="Jamais de vente" value={String(compteurs.jamais_vendu)} Icone={ShoppingCart} fondIcone="bg-status-credit-bg" couleurIcone="text-status-credit" />
      </div>

      {gereEquipe && <SeuilInactivite jours={jours_inactivite} />}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <nav aria-label="Filtrer" className="flex flex-wrap gap-2">
          {FILTRES_ACTIVITE.map((f) => (
            <Link
              key={f.valeur}
              href={lien(f.valeur, q)}
              aria-current={f.valeur === filtre ? "page" : undefined}
              className={`rounded-full px-4 py-2 text-sm font-medium ${
                f.valeur === filtre ? "bg-hero-deep text-white" : "border border-line bg-card text-ink"
              }`}
            >
              {f.label} <span className="font-mono opacity-70">{nombreParFiltre[f.valeur]}</span>
            </Link>
          ))}
        </nav>
        {autorise && (
          <>
            <form action="/admin/activite" className="flex flex-1 gap-2 lg:justify-end">
              {filtre !== "inactifs" && <input type="hidden" name="filtre" value={filtre} />}
              <input
                type="search"
                name="q"
                defaultValue={q}
                placeholder="Nom, e-mail ou téléphone"
                className="w-full rounded-xl border border-line bg-card px-3 py-2 text-ink lg:max-w-xs"
              />
              <button type="submit" className="rounded-xl bg-secondary px-4 py-2 text-sm font-medium text-ink">
                Chercher
              </button>
            </form>
            <a
              href={lien(filtre, q, 1, "/admin/activite/export")}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-medium text-white"
            >
              <Download className="h-4 w-4" /> CSV
            </a>
            <a
              href={`${lien(filtre, q, 1, "/admin/activite/export")}${q || filtre !== "inactifs" ? "&" : "?"}format=xlsx`}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-medium text-white"
            >
              <Download className="h-4 w-4" /> Excel
            </a>
          </>
        )}
      </div>

      {!autorise ? (
        <p className="rounded-2xl border border-line bg-card p-8 text-center text-ink-muted">
          Votre rôle donne accès aux compteurs seulement, pas à la liste des commerçants.
        </p>
      ) : lignes.length === 0 ? (
        <p className="rounded-2xl border border-line bg-card p-8 text-center text-ink-muted">
          Aucun commerçant dans cette liste.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-card">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="border-b border-line text-[10.5px] font-bold tracking-wide text-ink-muted uppercase">
              <tr>
                <th className="px-4 py-3">Établissement</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Inscription</th>
                <th className="px-4 py-3">Dernière connexion</th>
                <th className="px-4 py-3">Dernière vente</th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-4 py-3">Relance</th>
              </tr>
            </thead>
            <tbody>
              {lignes.map((l) => {
                const jours = joursDepuis(l.derniere_activite ?? l.inscrit_le);
                const wa = lienWhatsApp(l.telephone);
                return (
                  <tr key={l.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-3">
                      <Link href={`/admin/commercants/${l.id}`} className="font-medium text-ink hover:text-accent">
                        {l.nom_commerce || "Sans nom"}
                      </Link>
                      {!l.compte_actif && <span className="ml-2 text-xs text-ink-muted">(compte désactivé)</span>}
                      {l.nom_commercant && <div className="text-xs text-ink-muted">{l.nom_commercant}</div>}
                    </td>
                    <td className="px-4 py-3 text-ink-muted">
                      <div>{l.email ?? "—"}</div>
                      <div className="font-mono text-xs">{l.telephone ?? "—"}</div>
                    </td>
                    <td className="px-4 py-3 text-ink-muted">{dateCourte(l.inscrit_le)}</td>
                    <td className="px-4 py-3 text-ink-muted">{l.derniere_connexion ? dateCourte(l.derniere_connexion) : "Jamais"}</td>
                    <td className="px-4 py-3 text-ink-muted">
                      {l.derniere_vente ? dateCourte(l.derniere_vente) : <span className="text-status-credit">Aucune vente</span>}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                          l.statut === "actif"
                            ? "bg-status-paye-bg text-status-paye"
                            : "bg-status-impaye-bg text-status-impaye"
                        }`}
                      >
                        {l.statut === "actif" ? "Actif" : `Inactif · ${jours} j`}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {wa ? (
                        <a href={wa} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-accent hover:underline">
                          WhatsApp
                        </a>
                      ) : (
                        <span className="text-ink-muted">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Pagination page={page} totalPages={totalPages} makeHref={(p) => lien(filtre, q, p)} />
    </main>
  );
}
