import Link from "next/link";
import type { BoutiqueListe } from "@/lib/dashboard/admin-queries";
import CommercantAvatar from "@/components/admin/CommercantAvatar";

type TopCommercantsPanelProps = {
  overviews: BoutiqueListe[];
};

const NOMBRE_AFFICHE = 5;

function formaterDateInscription(dateIso: string): string {
  return new Date(dateIso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
}

// Boutiques les plus récemment actives, déjà triées et limitées côté base
// (listTopCommercants). Plus de montant par boutique : le CA d'une boutique
// n'est lisible qu'avec une autorisation motivée. Liste complète sur
// /admin/dashboard.
export default function TopCommercantsPanel({ overviews }: TopCommercantsPanelProps) {
  const classement = overviews.slice(0, NOMBRE_AFFICHE);

  return (
    <div className="rounded-2xl border border-line bg-card p-5">
      <div className="mb-3.5 flex items-center justify-between">
        <span className="text-[10.5px] font-bold tracking-wide text-ink-muted uppercase">
          Commerçants récemment actifs
        </span>
        <Link href="/admin/dashboard" className="text-[12.5px] font-bold text-accent-dark">
          Voir tout →
        </Link>
      </div>

      {classement.length === 0 && <p className="text-sm text-ink-muted">Aucun commerçant.</p>}

      {classement.map((boutique, index) => (
        <div
          key={boutique.id}
          className="flex items-center gap-3 border-b border-line py-2.5 last:border-b-0"
        >
          <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[6px] bg-secondary text-[11px] font-bold text-ink-muted">
            {index + 1}
          </span>
          <CommercantAvatar logoUrl={null} nom={boutique.nom_commerce} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-semibold text-ink">
              {boutique.nom_commerce}
            </p>
            <p className="text-[11px] text-ink-muted">
              Inscrit le {formaterDateInscription(boutique.cree_le)}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}
