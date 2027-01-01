import DocumentStatsGrid from "@/components/rapports/document/DocumentStatsGrid";
import VentesParStatutSection from "@/components/rapports/VentesParStatutSection";
import type { Rapport } from "@/lib/rapports/queries";
import type { Barre } from "@/lib/rapports/indicateurs";

const fcfa = (montant: number) => `${Math.round(montant).toLocaleString("fr-FR")} FCFA`;

// Une barre par ligne, le montant écrit à côté : lisible sur téléphone et à l'impression.
function Barres({ titre, barres }: { titre: string; barres: Barre[] }) {
  if (barres.length === 0) return null;
  const max = Math.max(1, ...barres.map((b) => b.montant));

  return (
    <div className="mb-[28px]">
      <p className="mb-[10px] text-[13px] font-bold text-[#1a1a1a]">{titre}</p>
      <ul className="flex flex-col gap-[6px]">
        {barres.map((barre) => (
          <li key={barre.libelle} className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-2 text-[12px] text-[#1a1a1a]">
            <span className="truncate">{barre.libelle}</span>
            <span className="h-[10px]">
              <span
                className="block h-full rounded-r bg-accent [print-color-adjust:exact]"
                style={{ width: `${(barre.montant / max) * 100}%` }}
              />
            </span>
            <span className="font-jetbrains text-right tabular-nums">{fcfa(barre.montant)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function ContenuRapport({ rapport }: { rapport: Rapport }) {
  const { marge } = rapport;
  // Tant qu'aucun prix d'achat n'est saisi, la marge est cachée plutôt que fausse.
  const margeConnue = marge.cout > 0;

  return (
    <>
      <DocumentStatsGrid
        stats={[
          { label: "Chiffre d'affaires", valeur: fcfa(rapport.chiffreAffaires) },
          { label: "Encaissé", valeur: fcfa(rapport.encaisse) },
          { label: "On me doit (aujourd'hui)", valeur: fcfa(rapport.onMeDoit) },
          { label: "Dépensé", valeur: fcfa(rapport.depenses) },
          { label: "En caisse à la fin", valeur: fcfa(rapport.caisse) },
        ]}
      />

      {margeConnue ? (
        <DocumentStatsGrid
          stats={[
            { label: "Coût des marchandises vendues", valeur: fcfa(marge.cout) },
            { label: "Marge brute", valeur: fcfa(marge.marge) },
            { label: "Taux de marge", valeur: marge.chiffre > 0 ? `${Math.round((marge.marge / marge.chiffre) * 100)} %` : "—" },
            { label: "Résultat estimé", valeur: fcfa(rapport.resultat) },
          ]}
        />
      ) : (
        <p className="mb-[28px] text-[13px] text-[#1a1a1a]">
          Saisissez les prix d&apos;achat de vos produits pour voir votre marge.
        </p>
      )}

      {margeConnue && (
        <p className="-mt-[18px] mb-[28px] text-[11px] text-[#777]">
          Le résultat estimé est la marge moins les dépenses (hors marchandise). Ce n&apos;est pas un bénéfice comptable.
          {marge.sansPrix > 0 && ` ${marge.sansPrix} vente(s) contiennent un article sans prix d'achat, non compté dans la marge.`}
        </p>
      )}

      {(rapport.personnel.apports > 0 || rapport.personnel.retraits > 0) && (
        <>
          <DocumentStatsGrid
            stats={[
              { label: "Apports personnels", valeur: fcfa(rapport.personnel.apports) },
              { label: "Retraits personnels", valeur: fcfa(rapport.personnel.retraits) },
            ]}
          />
          <p className="-mt-[18px] mb-[28px] text-[11px] text-[#777]">Votre argent : ni des ventes ni des dépenses.</p>
        </>
      )}

      <Barres titre="Ventes" barres={rapport.ventesDansLeTemps} />
      <Barres titre="Dépenses par catégorie" barres={rapport.depensesParCategorie} />

      <VentesParStatutSection statuts={rapport.ventesParStatut} />
    </>
  );
}
