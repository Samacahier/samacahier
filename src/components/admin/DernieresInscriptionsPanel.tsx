import Link from "next/link";
import type { DerniereInscription } from "@/lib/dashboard/admin-queries";

export default function DernieresInscriptionsPanel({
  inscriptions,
}: {
  inscriptions: DerniereInscription[];
}) {
  return (
    <div className="rounded-2xl border border-line bg-card p-5">
      <div className="mb-3.5 flex items-center justify-between">
        <span className="text-[10.5px] font-bold tracking-wide text-ink-muted uppercase">
          Dernières inscriptions
        </span>
        <Link href="/admin/dashboard" className="lien-tactile text-[12.5px] font-bold text-accent-dark">
          Boutiques →
        </Link>
      </div>

      {inscriptions.length === 0 && (
        <p className="text-sm text-ink-muted">Aucune inscription pour le moment.</p>
      )}

      {inscriptions.map((boutique) => (
        <Link
          key={boutique.id}
          href={`/admin/commercants/${boutique.id}`}
          className="flex min-h-[48px] items-center justify-between gap-3 border-b border-line py-2.5 last:border-b-0 hover:bg-page"
        >
          <span className="truncate text-[12.5px] font-semibold text-ink">
            {boutique.nomCommerce || "Sans nom"}
          </span>
          <span className="shrink-0 text-[11px] text-ink-muted">
            {new Date(boutique.creeLe).toLocaleDateString("fr-FR")}
          </span>
        </Link>
      ))}
    </div>
  );
}
