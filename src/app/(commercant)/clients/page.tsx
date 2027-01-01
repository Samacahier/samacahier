import { createClient } from "@/lib/supabase/server";
import { listClients } from "@/lib/clients/queries";
import ClientList from "@/components/clients/ClientList";
import { listCreances } from "@/lib/creances/queries";
import { creditsDuClient, totalDu } from "@/lib/clients/suivi";
import { getBoutique } from "@/lib/equipe/boutique";

export default async function ClientsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const boutique = await getBoutique();

  const [clients, creances] = user
    ? await Promise.all([listClients(boutique!.id), listCreances(boutique!.id)])
    : [[], []];
  const dus = Object.fromEntries(clients.map((c) => [c.id, totalDu(creditsDuClient(c, creances))]));

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 lg:max-w-[1440px] lg:px-14 lg:py-12">
      <ClientList clients={clients} dus={dus} />
    </main>
  );
}
