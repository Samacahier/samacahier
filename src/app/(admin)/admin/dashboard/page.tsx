import { listBoutiquesPage } from "@/lib/dashboard/admin-queries";
import { lireStatut, type StatutBoutique } from "@/lib/admin/boutiques";
import { aPermission } from "@/lib/admin/permissions";
import CommercantsTable from "@/components/admin/CommercantsTable";
import { getJoursInactivite } from "@/lib/admin/inactivite";
import Pagination from "@/components/admin/Pagination";
import AutoRefresh from "@/components/admin/AutoRefresh";

const PAR_PAGE = 24;

type SearchParams = {
  page?: string;
  q?: string;
  statut?: string;
};

function makeHref(q: string | undefined, statut: StatutBoutique, page: number): string {
  const query = new URLSearchParams();
  if (q) query.set("q", q);
  if (statut !== "tous") query.set("statut", statut);
  if (page > 1) query.set("page", String(page));

  const qs = query.toString();
  return `/admin/dashboard${qs ? `?${qs}` : ""}`;
}

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  if (!(await aPermission("boutiques.voir"))) {
    return (
      <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-8 lg:px-14 lg:py-12">
        <h1 className="text-2xl font-semibold text-ink">Boutiques</h1>
        <p className="text-sm text-ink-muted">Cette page est réservée au support et aux super admins.</p>
      </main>
    );
  }

  const params = await searchParams;
  const page = Math.max(1, Number(params.page) || 1);
  const statut = lireStatut(params.statut);

  const { boutiques, total } = await listBoutiquesPage({
    page,
    pageSize: PAR_PAGE,
    recherche: params.q,
    statut,
  });
  const totalPages = Math.max(1, Math.ceil(total / PAR_PAGE));

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 lg:max-w-[1440px] lg:px-14 lg:py-12">
      <AutoRefresh />
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-ink">Boutiques</h1>
        <p className="text-sm text-ink-muted">
          {total.toLocaleString("fr-FR")} boutique{total > 1 ? "s" : ""}, de la plus récemment
          active à la moins active.
        </p>
      </div>
      <CommercantsTable boutiques={boutiques} recherche={params.q ?? ""} statut={statut} jours={await getJoursInactivite()} />
      <Pagination page={page} totalPages={totalPages} makeHref={(p) => makeHref(params.q, statut, p)} />
    </main>
  );
}
