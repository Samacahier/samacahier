import Link from "next/link";
import { redirect } from "next/navigation";
import { listAdminLogsPage } from "@/lib/admin/logs-queries";
import { listerEquipe } from "@/lib/admin/equipe-queries";
import { aPermission, getRoleEquipe } from "@/lib/admin/permissions";
import { LIBELLES_ROLE } from "@/lib/admin/equipe";
import {
  LIBELLES_ACTION,
  LIBELLES_CIBLE,
  LIBELLES_RESULTAT,
  hrefJournal,
  lireFiltresJournal,
} from "@/lib/admin/journal";
import SectionTable from "@/components/admin/SectionTable";
import Pagination from "@/components/admin/Pagination";

const PAR_PAGE = 20;

const CHAMP =
  "min-h-[48px] rounded-xl border border-line bg-card px-3 text-sm text-ink focus:border-accent focus:outline-none";

function libelle(table: Record<string, string>, cle: string | null): string {
  if (!cle) return "—";
  return Object.hasOwn(table, cle) ? table[cle] : cle;
}

export default async function AdminJournalPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Le menu n'est qu'un confort : la décision se prend ici. La RLS limite
  // ensuite les lignes (Super Admin : tout ; Support : les siennes).
  const [voitTout, voitSiens] = await Promise.all([
    aPermission("audit.voir_tout"),
    aPermission("audit.voir_siens"),
  ]);
  if (!voitTout && !voitSiens) {
    redirect((await getRoleEquipe()) ? "/admin/vue-ensemble" : "/admin");
  }

  const filtres = lireFiltresJournal(await searchParams);
  const [{ logs, total }, equipe] = await Promise.all([
    listAdminLogsPage(filtres.page, PAR_PAGE, filtres),
    voitTout ? listerEquipe() : Promise.resolve([]),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAR_PAGE));
  if (filtres.page > totalPages) redirect(hrefJournal(filtres, totalPages));

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 lg:max-w-[1440px] lg:px-14 lg:py-12">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-ink">Journal d&apos;audit</h1>
        {!voitTout && (
          <p className="text-sm text-ink-muted">Vous voyez uniquement vos propres actions.</p>
        )}
      </div>

      <form method="get" action="/admin/journal" className="flex flex-wrap items-end gap-3">
        {voitTout && (
          <label className="flex flex-col gap-1 text-xs font-medium text-ink-muted">
            Personne
            <select name="admin" defaultValue={filtres.admin ?? ""} className={CHAMP}>
              <option value="">Toute l&apos;équipe</option>
              {equipe.map((membre) => (
                <option key={membre.userId} value={membre.userId}>
                  {membre.nom}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1 text-xs font-medium text-ink-muted">
          Action
          <select name="action" defaultValue={filtres.action ?? ""} className={CHAMP}>
            <option value="">Toutes</option>
            {Object.entries(LIBELLES_ACTION).map(([cle, texte]) => (
              <option key={cle} value={cle}>
                {texte}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-ink-muted">
          Cible
          <select name="cible" defaultValue={filtres.cible ?? ""} className={CHAMP}>
            <option value="">Toutes</option>
            {Object.entries(LIBELLES_CIBLE).map(([cle, texte]) => (
              <option key={cle} value={cle}>
                {texte}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-ink-muted">
          Du
          <input type="date" name="du" defaultValue={filtres.du ?? ""} className={CHAMP} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-ink-muted">
          Au
          <input type="date" name="au" defaultValue={filtres.au ?? ""} className={CHAMP} />
        </label>
        <button
          type="submit"
          className="min-h-[48px] rounded-xl bg-accent px-5 text-sm font-semibold text-white"
        >
          Filtrer
        </button>
        <Link
          href="/admin/journal"
          className="flex min-h-[48px] items-center px-2 text-sm font-medium text-accent-dark"
        >
          Effacer
        </Link>
      </form>

      <SectionTable
        titre={`${total.toLocaleString("fr-FR")} action${total > 1 ? "s" : ""}`}
        colonnes={["Date", "Personne", "Rôle", "Action", "Cible", "Résultat", "Motif", "Détail"]}
        lignes={logs.map((log) => [
          new Date(log.created_at).toLocaleString("fr-FR"),
          log.adminNom,
          libelle(LIBELLES_ROLE, log.role_au_moment),
          libelle(LIBELLES_ACTION, log.action),
          log.cible_type
            ? `${libelle(LIBELLES_CIBLE, log.cible_type)}${log.cibleNom ? ` — ${log.cibleNom}` : ""}`
            : (log.commercantNom ?? "—"),
          libelle(LIBELLES_RESULTAT, log.resultat),
          log.motif ?? "—",
          log.detail ?? "—",
        ])}
      />

      <Pagination
        page={filtres.page}
        totalPages={totalPages}
        makeHref={(p) => hrefJournal(filtres, p)}
      />
    </main>
  );
}
