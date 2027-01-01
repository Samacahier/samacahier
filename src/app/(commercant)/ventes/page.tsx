import { createClient } from "@/lib/supabase/server";
import Pagination from "@/components/admin/Pagination";
import { listVentesPage } from "@/lib/ventes/queries";
import { listStocks } from "@/lib/stocks/queries";
import { listClients } from "@/lib/clients/queries";
import { getCommercant } from "@/lib/commercants/queries";
import { listPacks } from "@/lib/packs/queries";
import VenteList from "@/components/ventes/VenteList";
import { getBoutique } from "@/lib/equipe/boutique";

const PAR_PAGE = 50;

export default async function VentesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Math.floor(Number(pageParam)) || 1);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const boutique = await getBoutique();

  const [resultat, produits, clients, commercant, packs] = user
    ? await Promise.all([
        listVentesPage(boutique!.id, page, PAR_PAGE),
        listStocks(boutique!.id),
        listClients(boutique!.id),
        getCommercant(boutique!.id),
        listPacks(boutique!.id),
      ])
    : [{ ventes: [], total: 0 }, [], [], null, []];

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 lg:max-w-[1440px] lg:px-14 lg:py-12">
      <VenteList ventes={resultat.ventes} produits={produits} packs={packs} clients={clients} commercant={commercant} />
      <Pagination
        page={page}
        totalPages={Math.max(1, Math.ceil(resultat.total / PAR_PAGE))}
        makeHref={(p) => `/ventes?page=${p}`}
      />
    </main>
  );
}
