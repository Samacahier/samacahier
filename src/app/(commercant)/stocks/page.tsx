import { createClient } from "@/lib/supabase/server";
import { listStocks } from "@/lib/stocks/queries";
import { listFournisseurs } from "@/lib/fournisseurs/queries";
import StockList from "@/components/stocks/StockList";
import { getBoutique } from "@/lib/equipe/boutique";

export default async function StocksPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const boutique = await getBoutique();

  const [stocks, fournisseurs] = user
    ? await Promise.all([listStocks(boutique!.id), listFournisseurs(boutique!.id)])
    : [[], []];

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 lg:max-w-[1440px] lg:px-14 lg:py-12">
      <StockList stocks={stocks} fournisseurs={fournisseurs} />
    </main>
  );
}
