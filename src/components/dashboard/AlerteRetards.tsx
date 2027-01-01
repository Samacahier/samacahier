import Link from "next/link";
import type { Retard } from "@/lib/clients/suivi";

const fcfa = (montant: number) => `${montant.toLocaleString("fr-FR")} FCFA`;

export default function AlerteRetards({ retards }: { retards: Retard[] }) {
  if (retards.length === 0) return null;
  const total = retards.reduce((s, r) => s + r.montant, 0);

  return (
    <details className="rounded-2xl border border-status-impaye bg-card px-4">
      <summary className="flex min-h-12 cursor-pointer items-center py-2 font-medium text-status-impaye">
        {retards.length} client{retards.length > 1 ? "s" : ""} en retard · {fcfa(total)}
      </summary>
      <ul className="divide-y divide-line border-t border-line">
        {retards.map((retard) => (
          <li key={retard.cle}>
            {/* Un crédit saisi sans client n'a pas de fiche : il se règle dans les crédits. */}
            <Link
              href={retard.clientId ? `/clients/${retard.clientId}` : "/caisse"}
              className="flex min-h-12 items-center justify-between gap-3 text-ink"
            >
              <span className="underline">{retard.nom}</span>
              <span className="font-medium">{fcfa(retard.montant)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
