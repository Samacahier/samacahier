"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { definirRoleEquipe, ajouterMembreEquipe } from "@/lib/admin/equipe-actions";
import { LIBELLES_ROLE, ROLES_EQUIPE } from "@/lib/admin/equipe";
import type { MembreEquipe } from "@/lib/admin/equipe-queries";
import type { RoleEquipe } from "@/lib/admin/permissions";

const champ = "rounded-xl border border-line bg-page px-3 py-2 text-sm text-ink";
const bouton =
  "rounded-xl bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-50";

export default function EquipeTable({
  membres,
  moiId,
}: {
  membres: MembreEquipe[];
  moiId: string;
}) {
  const router = useRouter();
  const [occupe, setOccupe] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [roleAjout, setRoleAjout] = useState<RoleEquipe>("support");
  // Un changement de rôle ou d'état donne ou retire des droits : il n'est appliqué
  // qu'après confirmation, jamais au simple choix dans la liste.
  const [aConfirmer, setAConfirmer] = useState<{
    userId: string;
    role: RoleEquipe;
    actif: boolean;
    phrase: string;
  } | null>(null);

  async function appliquer(cle: string, action: () => Promise<{ error: string | null }>) {
    setOccupe(cle);
    setErreur(null);
    const res = await action();
    setOccupe(null);
    if (res.error) {
      setErreur(res.error);
      return false;
    }
    router.refresh();
    return true;
  }

  async function confirmer() {
    if (!aConfirmer) return;
    const { userId, role, actif } = aConfirmer;
    setAConfirmer(null);
    await appliquer(userId, () => definirRoleEquipe(userId, role, actif));
  }

  async function ajouter(e: React.FormEvent) {
    e.preventDefault();
    const ok = await appliquer("ajout", () => ajouterMembreEquipe(email, roleAjout));
    if (ok) setEmail("");
  }

  return (
    <div className="flex flex-col gap-6">
      {erreur && (
        <p role="alert" className="rounded-xl bg-card p-3 text-sm text-status-impaye">
          {erreur}
        </p>
      )}

      <div className="flex flex-col gap-3">
        {membres.map((m) => {
          const moi = m.userId === moiId;
          return (
            <div
              key={m.userId}
              className="flex flex-col gap-3 rounded-2xl bg-card p-4 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between"
            >
              <div>
                <p className="font-medium text-ink">
                  {m.nom}
                  {moi && <span className="ml-2 text-xs text-ink-muted">(vous)</span>}
                </p>
                <p className="text-xs text-ink-muted">{m.actif ? "Actif" : "Désactivé"}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={`Rôle de ${m.nom}`}
                  className={champ}
                  value={aConfirmer?.userId === m.userId ? aConfirmer.role : m.role}
                  disabled={occupe !== null || aConfirmer !== null}
                  onChange={(e) => {
                    const role = e.target.value as RoleEquipe;
                    setErreur(null);
                    setAConfirmer(
                      role === m.role
                        ? null
                        : {
                            userId: m.userId,
                            role,
                            actif: m.actif,
                            phrase: `Passer ${m.nom} en ${LIBELLES_ROLE[role]} ?`,
                          },
                    );
                  }}
                >
                  {ROLES_EQUIPE.map((r) => (
                    <option key={r} value={r}>
                      {LIBELLES_ROLE[r]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="rounded-xl border border-line px-4 py-2 text-sm font-medium text-ink disabled:opacity-50"
                  disabled={occupe !== null || aConfirmer !== null || moi}
                  title={moi ? "Vous ne pouvez pas vous désactiver vous-même" : undefined}
                  onClick={() => {
                    setErreur(null);
                    setAConfirmer({
                      userId: m.userId,
                      role: m.role,
                      actif: !m.actif,
                      phrase: m.actif ? `Désactiver ${m.nom} ?` : `Réactiver ${m.nom} ?`,
                    });
                  }}
                >
                  {m.actif ? "Désactiver" : "Réactiver"}
                </button>
              </div>
              {aConfirmer?.userId === m.userId && (
                <div
                  role="alertdialog"
                  aria-label="Confirmation"
                  className="flex flex-wrap items-center gap-2 rounded-xl bg-page p-3 lg:basis-full"
                >
                  <p className="text-sm font-medium text-ink">{aConfirmer.phrase}</p>
                  <button type="button" className={bouton} onClick={confirmer}>
                    Confirmer
                  </button>
                  <button
                    type="button"
                    className="rounded-xl border border-line px-4 py-2 text-sm font-medium text-ink"
                    onClick={() => setAConfirmer(null)}
                  >
                    Annuler
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <form onSubmit={ajouter} className="flex flex-col gap-3 rounded-2xl bg-card p-4">
        <h2 className="font-semibold text-ink">Ajouter un membre</h2>
        <p className="text-sm text-ink-muted">
          Saisissez l&apos;e-mail d&apos;un compte déjà inscrit. Aucun compte n&apos;est créé ici.
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="adresse@exemple.com"
            aria-label="E-mail du compte"
            className={`${champ} min-w-0 flex-1`}
          />
          <select
            aria-label="Rôle du nouveau membre"
            className={champ}
            value={roleAjout}
            onChange={(e) => setRoleAjout(e.target.value as RoleEquipe)}
          >
            {ROLES_EQUIPE.map((r) => (
              <option key={r} value={r}>
                {LIBELLES_ROLE[r]}
              </option>
            ))}
          </select>
          <button type="submit" className={bouton} disabled={occupe !== null}>
            Ajouter
          </button>
        </div>
      </form>
    </div>
  );
}
