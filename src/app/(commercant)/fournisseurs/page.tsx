import { createClient } from "@/lib/supabase/server";
import { listFournisseurs } from "@/lib/fournisseurs/queries";
import FournisseurList from "@/components/fournisseurs/FournisseurList";
import { getBoutique } from "@/lib/equipe/boutique";

export default async function FournisseursPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const boutique = await getBoutique();

  const fournisseurs = user ? await listFournisseurs(boutique!.id) : [];

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 lg:max-w-[1440px] lg:px-14 lg:py-12">
      <FournisseurList fournisseurs={fournisseurs} />
    </main>
  );
}
