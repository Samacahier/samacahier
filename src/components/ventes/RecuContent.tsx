import { dateFr } from "@/lib/utils/format";
import { libelleMode } from "@/lib/caisse/flux";
import type { Vente, VenteAvecLignes } from "@/types/database";
import { lignesDeVente, sousTotal } from "@/lib/ventes/panier";
import { etatVente } from "@/lib/documents/format";

export type RecuData = {
  nomCommerce: string;
  telephone: string | null;
  adresse: string | null;
  activite: string | null;
  clientNom: string;
  clientTelephone?: string | null;
  vente: VenteAvecLignes;
};

const STATUT_LABELS: Record<Vente["statut"], string> = {
  paye: "PAYÉ",
  credit: "CRÉDIT",
  impaye: "IMPAYÉ",
};

function formaterMontant(montant: number): string {
  return `${montant.toLocaleString("fr-FR")} F`;
}

// Contenu du reçu : fond blanc, texte noir, police monospace — reproduit
// fidèlement le prototype thermique de Binetou, indépendant de la palette
// du reste de l'app. Utilisé par la modale d'aperçu et par la page
// /ventes/[id]/recu (lien de partage).
export default function RecuContent({ nomCommerce, telephone, adresse, activite, clientNom, clientTelephone, vente }: RecuData) {
  const lignes = lignesDeVente(vente);
  const { statut, encaisse: montantEncaisse, reste: resteAPayer } = etatVente(vente);

  return (
    <div
      id="recu-imprimable"
      className="mx-auto w-full max-w-[320px] bg-white p-4 font-mono text-[11px] leading-tight text-black shadow-md"
    >
      <p className="text-center text-sm font-bold uppercase">{nomCommerce}</p>
      {telephone && <p className="text-center">{telephone}</p>}
      {adresse && <p className="text-center uppercase">{adresse}</p>}
      {activite && <p className="text-center uppercase">{activite}</p>}

      <div className="my-1.5 border-t border-black" />

      <p className="text-center font-bold">REÇU DE VENTE</p>
      <div className="h-1.5" />

      <div className="flex justify-between">
        <span>N° {vente.code_vente}</span>
        <span>{dateFr(vente.date_vente)}</span>
      </div>
      <p className="font-bold">Client : {clientNom}</p>
      {clientTelephone && <p>Tél. : {clientTelephone}</p>}
      <div className="h-1.5" />

      <div className="grid grid-cols-[1fr_2rem_3.5rem_3.75rem] gap-1 border-b border-black pb-1 font-bold">
        <span>PRODUIT</span>
        <span className="text-right">QTÉ</span>
        <span className="text-right">PRIX</span>
        <span className="text-right">TOTAL</span>
      </div>
      {lignes.map((ligne, i) => (
        <div key={ligne.id ?? i} className="grid grid-cols-[1fr_2rem_3.5rem_3.75rem] gap-1">
          <span className="break-words">{ligne.description}</span>
          <span className="text-right whitespace-nowrap">{ligne.quantite}</span>
          <span className="text-right whitespace-nowrap">{formaterMontant(ligne.prix_unitaire)}</span>
          <span className="text-right whitespace-nowrap">{formaterMontant(ligne.quantite * ligne.prix_unitaire)}</span>
        </div>
      ))}
      <div className="h-1.5" />

      <div className="flex justify-between">
        <span>Sous-total</span>
        <span>{formaterMontant(sousTotal(lignes))}</span>
      </div>
      <div className="flex justify-between">
        <span>Remise</span>
        <span>{formaterMontant(vente.remise)}</span>
      </div>
      <div className="my-1 border-t border-black" />
      <div className="flex justify-between text-sm font-bold">
        <span>TOTAL À PAYER</span>
        <span>{formaterMontant(vente.montant_total)}</span>
      </div>
      <div className="flex justify-between">
        <span>Montant encaissé</span>
        <span>{formaterMontant(montantEncaisse)}</span>
      </div>
      <div className="flex justify-between">
        <span>Reste à payer</span>
        <span>{formaterMontant(resteAPayer)}</span>
      </div>
      <div className="flex justify-between">
        <span>Mode de paiement</span>
        <span>{libelleMode(vente.mode_paiement)}</span>
      </div>
      <div className="h-2" />

      <div className="border border-black px-4 py-1 font-bold inline-block">
        {STATUT_LABELS[statut]}
      </div>

      <div className="my-2 border-t border-dashed border-black" />

      <p className="text-center">Merci pour votre confiance !</p>
      <div className="h-1.5" />
      <p className="text-center text-[10px] text-gray-500">Géré avec Sama Cahier</p>
    </div>
  );
}
