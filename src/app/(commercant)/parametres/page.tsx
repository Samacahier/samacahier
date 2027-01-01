import { createClient } from "@/lib/supabase/server";
import MoyensPaiementForm from "@/components/parametres/MoyensPaiementForm";
import { getCommercant } from "@/lib/commercants/queries";
import ChangerMotDePasse from "@/components/parametres/ChangerMotDePasse";
import DeviseForm from "@/components/parametres/DeviseForm";
import DelaiAlerteForm from "@/components/parametres/DelaiAlerteForm";
import FondDeDepartForm from "@/components/parametres/FondDeDepartForm";
import VenteHorsStockForm from "@/components/parametres/VenteHorsStockForm";
import SupprimerCompte from "@/components/parametres/SupprimerCompte";
import { getBoutique } from "@/lib/equipe/boutique";
import { emailAffichable } from "@/lib/equipe/droits";

export default async function ParametresPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const boutique = await getBoutique();
  const commercant = user ? await getCommercant(boutique!.id) : null;

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 lg:max-w-[1440px] lg:px-14 lg:py-12">
      <h1 className="text-2xl font-semibold text-ink">Paramètres</h1>

      {/* Un compte créé sur le téléphone n'a pas de mot de passe. */}
      {emailAffichable(user?.email) && <ChangerMotDePasse />}

      {boutique?.proprietaire && commercant && (
        <>
          <FondDeDepartForm commercantId={commercant.id} caisse={commercant.solde_initial_caisse} poche={commercant.solde_initial_poche} />
          <DelaiAlerteForm commercantId={commercant.id} delai={commercant.delai_alerte_jours} />
          <MoyensPaiementForm commercantId={commercant.id} actifs={commercant.moyens_paiement} />
          <VenteHorsStockForm commercantId={commercant.id} autorisee={commercant.vente_hors_stock} />
        </>
      )}

      {boutique?.proprietaire && commercant && <DeviseForm commercantId={commercant.id} deviseActuelle={commercant.devise} />}

      {boutique?.proprietaire && <SupprimerCompte />}
    </main>
  );
}
