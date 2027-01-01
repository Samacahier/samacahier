"use client";

import { montantsLisibles } from "@/lib/utils/format";
import { useState, type FormEvent } from "react";
import Modal from "@/components/ui/Modal";
import { ajouterEmploye, changerMotDePasseEmploye, modifierEmploye, supprimerEmploye } from "@/lib/equipe/queries";
import { DROITS, type Droit } from "@/lib/equipe/droits";

export type Employe = { user_id: string; nom: string; telephone: string; droits: string[]; actif: boolean };

const CHAMP = "min-h-12 w-full rounded-xl border border-line bg-card px-3 text-ink";

export default function EquipeList({ employes }: { employes: Employe[] }) {
  // null : fermé ; "nouveau" ou l'identifiant de l'employé modifié.
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function agir(action: () => Promise<{ error: string | null }>) {
    setError(null);
    const resultat = await action();
    if (resultat.error) setError(resultat.error);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-ink">Mon équipe</h1>
        <button type="button" onClick={() => setOuvert("nouveau")} className="min-h-12 rounded-xl bg-accent px-4 font-medium text-white">
          Ajouter un employé
        </button>
      </div>
      {error && <p className="text-sm text-status-impaye">{error}</p>}

      {employes.length === 0 ? (
        <p className="text-sm text-ink-muted">Aucun employé. Chacun aura son numéro et son mot de passe, sans connaître les vôtres.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {employes.map((e) => (
            <li key={e.user_id} className="rounded-2xl bg-card p-4">
              <p className="font-medium text-ink">
                {e.nom}
                {!e.actif && <span className="text-sm text-status-impaye"> · Accès coupé</span>}
              </p>
              <p className="text-sm text-ink-muted">
                {e.telephone} · {["Vendre", ...DROITS.filter((d) => e.droits.includes(d.valeur)).map((d) => d.libelle)].join(", ")}
              </p>
              <div className="mt-2 flex flex-wrap gap-4 text-sm">
                <button type="button" onClick={() => setOuvert(e.user_id)} className="min-h-12 underline">
                  Modifier
                </button>
                <button type="button" onClick={() => agir(() => modifierEmploye(e.user_id, { actif: !e.actif }))} className="min-h-12 underline">
                  {e.actif ? "Couper l'accès" : "Rouvrir l'accès"}
                </button>
                <button
                  type="button"
                  onClick={() => window.confirm(`Supprimer le compte de ${e.nom} ?`) && agir(() => supprimerEmploye(e.user_id))}
                  className="min-h-12 text-status-impaye underline"
                >
                  Supprimer
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {ouvert && (
        <Modal title={ouvert === "nouveau" ? "Ajouter un employé" : "Modifier l'employé"} onClose={() => setOuvert(null)}>
          <EmployeForm employe={employes.find((e) => e.user_id === ouvert) ?? null} onSuccess={() => setOuvert(null)} />
        </Modal>
      )}
    </div>
  );
}

function EmployeForm({ employe, onSuccess }: { employe: Employe | null; onSuccess: () => void }) {
  const [nom, setNom] = useState(employe?.nom ?? "");
  const [telephone, setTelephone] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [droits, setDroits] = useState<Droit[]>((employe?.droits ?? []) as Droit[]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    let resultat = employe
      ? await modifierEmploye(employe.user_id, { nom, droits })
      : await ajouterEmploye({ nom, telephone, motDePasse, droits });
    if (!resultat.error && employe && motDePasse) resultat = await changerMotDePasseEmploye(employe.user_id, motDePasse);
    setLoading(false);
    if (resultat.error) setError(resultat.error);
    else onSuccess();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm text-ink-muted">
        Nom
        <input required value={nom} onChange={(e) => setNom(e.target.value)} className={CHAMP} />
      </label>
      {!employe && (
        <label className="flex flex-col gap-1 text-sm text-ink-muted">
          Numéro de téléphone
          <input required type="tel" value={telephone} onChange={(e) => setTelephone(e.target.value)} className={CHAMP} />
        </label>
      )}
      <label className="flex flex-col gap-1 text-sm text-ink-muted">
        {employe ? "Nouveau mot de passe (laisser vide pour garder)" : "Mot de passe à lui donner (8 caractères au moins)"}
        <input
          type="text"
          autoComplete="off"
          required={!employe}
          minLength={8}
          value={motDePasse}
          onChange={(e) => setMotDePasse(e.target.value)}
          className={CHAMP}
        />
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm text-ink-muted">Il peut toujours vendre. Ajoutez :</legend>
        {DROITS.map((d) => (
          <label key={d.valeur} className="flex min-h-12 items-center gap-3">
            <input
              type="checkbox"
              checked={droits.includes(d.valeur)}
              onChange={(e) => setDroits((liste) => (e.target.checked ? [...liste, d.valeur] : liste.filter((v) => v !== d.valeur)))}
              className="h-5 w-5"
            />
            <span>
              <span className="block text-ink">{d.libelle}</span>
              <span className="block text-xs text-ink-muted">{montantsLisibles(d.detail ?? "")}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {error && <p className="text-sm text-status-impaye">{error}</p>}
      <button type="submit" disabled={loading} className="min-h-12 rounded-xl bg-accent font-medium text-white disabled:opacity-50">
        {loading ? "Enregistrement..." : "Enregistrer"}
      </button>
    </form>
  );
}
