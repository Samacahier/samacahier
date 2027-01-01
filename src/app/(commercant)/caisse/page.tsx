import { createClient } from "@/lib/supabase/server";
import { listCaisse } from "@/lib/caisse/queries";
import { getCommercant } from "@/lib/commercants/queries";
import { listClients } from "@/lib/clients/queries";
import { listCreances } from "@/lib/creances/queries";
import TresorerieTabs from "@/components/tresorerie/TresorerieTabs";
import { getBoutique } from "@/lib/equipe/boutique";

export default async function TresoreriePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const boutique = await getBoutique();

  const [commercant, mouvements, creances, clients] = user
    ? await Promise.all([
        getCommercant(boutique!.id),
        listCaisse(boutique!.id),
        listCreances(boutique!.id),
        listClients(boutique!.id),
      ])
    : [null, [], [], []];

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 lg:max-w-[1440px] lg:px-14 lg:py-12">
      <TresorerieTabs commercant={commercant} mouvements={mouvements} creances={creances} clients={clients} />
    </main>
  );
}
