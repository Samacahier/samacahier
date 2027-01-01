import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { listStocks } from "@/lib/stocks/queries";
import { listPacks } from "@/lib/packs/queries";
import PackList from "@/components/packs/PackList";
import { getBoutique } from "@/lib/equipe/boutique";

export default async function PacksPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const boutique = await getBoutique();
  if (!user) return null;

  const [packs, produits] = await Promise.all([listPacks(boutique!.id), listStocks(boutique!.id)]);

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-8">
      <Link href="/stocks" className="flex min-h-12 w-fit items-center gap-1 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" />
        Produits
      </Link>
      <PackList packs={packs} produits={produits} />
    </main>
  );
}
