import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { listStocks } from "@/lib/stocks/queries";
import { listClients } from "@/lib/clients/queries";
import { listPacks } from "@/lib/packs/queries";
import DevisForm from "@/components/documents/DevisForm";
import { getBoutique } from "@/lib/equipe/boutique";

export default async function NouveauDevisPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const boutique = await getBoutique();
  if (!user) return null;

  const [produits, packs, clients] = await Promise.all([listStocks(boutique!.id), listPacks(boutique!.id), listClients(boutique!.id)]);

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-8">
      <Link href="/documents" className="flex min-h-12 w-fit items-center gap-1 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" />
        Devis et factures
      </Link>
      <h1 className="text-2xl font-semibold text-ink">Nouveau devis</h1>
      <DevisForm produits={produits} packs={packs} clients={clients} />
    </main>
  );
}
