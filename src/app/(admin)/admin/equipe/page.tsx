import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getRoleEquipe } from "@/lib/admin/permissions";
import { listerEquipe } from "@/lib/admin/equipe-queries";
import EquipeTable from "@/components/admin/EquipeTable";

export default async function AdminEquipePage() {
  // Le menu n'est qu'un confort : la décision se prend ici, côté serveur.
  const supabase = await createClient();
  const { data: autorise } = await supabase.rpc("a_permission", { p: "equipe.gerer" });
  if (autorise !== true) redirect((await getRoleEquipe()) ? "/admin/vue-ensemble" : "/admin");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const membres = await listerEquipe();

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 lg:px-14 lg:py-12">
      <h1 className="text-2xl font-semibold text-ink">Équipe et rôles</h1>
      <EquipeTable membres={membres} moiId={user?.id ?? ""} />
    </main>
  );
}
