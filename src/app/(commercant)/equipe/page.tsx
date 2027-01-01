import { montantsLisibles } from "@/lib/utils/format";
import Link from "next/link";
import { listEquipe, listJournal } from "@/lib/equipe/queries";
import { getBoutique } from "@/lib/equipe/boutique";
import EquipeList from "@/components/equipe/EquipeList";

const moment = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Dakar" });

export default async function EquipePage({ searchParams }: { searchParams: Promise<{ qui?: string }> }) {
  const { qui } = await searchParams;
  const boutique = await getBoutique();
  if (!boutique?.proprietaire) return null;

  const employes = await listEquipe();
  const noms = new Map([[boutique.id, "Vous"], ...employes.map((e) => [e.user_id, e.nom] as const)]);
  const auteur = qui && noms.has(qui) ? qui : null;
  const journal = await listJournal(auteur);

  const filtres: [string | null, string][] = [[null, "Tout le monde"], ...noms];

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-8">
      <EquipeList employes={employes} />

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-ink">Qui a fait quoi</h2>
        <nav className="flex flex-wrap gap-2">
          {filtres.map(([id, nom]) => (
            <Link
              key={id ?? "tous"}
              href={id ? `/equipe?qui=${id}` : "/equipe"}
              className={`flex min-h-12 items-center rounded-full px-4 text-sm ${auteur === id ? "bg-accent text-white" : "bg-card text-ink"}`}
            >
              {nom}
            </Link>
          ))}
        </nav>
        {journal.length === 0 ? (
          <p className="text-sm text-ink-muted">Aucune opération.</p>
        ) : (
          <ul className="divide-y divide-line rounded-2xl bg-card px-4">
            {journal.map((ligne) => (
              <li key={ligne.id} className="py-3">
                <p className="text-ink">{ligne.action}</p>
                <p className="break-words text-sm text-ink-muted">{montantsLisibles(ligne.detail ?? "")}</p>
                <p className="text-xs text-ink-muted">
                  {moment(ligne.created_at)} · {noms.get(ligne.auteur_id ?? "") ?? "Ancien employé"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
