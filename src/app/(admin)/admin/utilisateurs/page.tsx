import { redirect } from "next/navigation";
import { listBoutiquesPage } from "@/lib/dashboard/admin-queries";
import { aPermission, getRoleEquipe } from "@/lib/admin/permissions";
import UtilisateursTable from "@/components/admin/UtilisateursTable";
import Pagination from "@/components/admin/Pagination";

const PAR_PAGE = 20;

type SearchParams = { page?: string; q?: string };

function makeHref(q: string | undefined, page: number): string {
  const query = new URLSearchParams();
  if (q) query.set("q", q);
  if (page > 1) query.set("page", String(page));
  const qs = query.toString();
  return `/admin/utilisateurs${qs ? `?${qs}` : ""}`;
}

export default async function AdminUtilisateursPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  // Le menu n'est qu'un confort : la décision se prend ici, côté serveur.
  if (!(await aPermission("boutiques.voir"))) {
    redirect((await getRoleEquipe()) ? "/admin/vue-ensemble" : "/admin");
  }

  const params = await searchParams;
  const page = Math.max(1, Number(params.page) || 1);
  const [{ boutiques, total }, peutSuspendre, peutReinitialiser] = await Promise.all([
    listBoutiquesPage({ page, pageSize: PAR_PAGE, recherche: params.q }),
    aPermission("boutiques.suspendre"),
    aPermission("comptes.reinitialiser"),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAR_PAGE));

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 lg:px-14 lg:py-12">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-ink">Utilisateurs</h1>
        <p className="text-sm text-ink-muted">
          {total.toLocaleString("fr-FR")} compte{total > 1 ? "s" : ""} de commerçants.
        </p>
      </div>
      <UtilisateursTable
        comptes={boutiques}
        recherche={params.q ?? ""}
        peutSuspendre={peutSuspendre}
        peutReinitialiser={peutReinitialiser}
      />
      <Pagination page={page} totalPages={totalPages} makeHref={(p) => makeHref(params.q, p)} />
    </main>
  );
}
