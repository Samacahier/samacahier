"use client";

import { useMoyens } from "@/components/parametres/MoyensProvider";
import { useState, type FormEvent } from "react";
import Modal from "@/components/ui/Modal";
import NumberField from "@/components/ui/NumberField";
import { createMouvement, transferer } from "@/lib/caisse/queries";
import { createDepense } from "@/lib/depenses/queries";
import { APPORT, RETRAIT, type ModeSaisi } from "@/lib/caisse/flux";
import type { Caisse } from "@/types/database";

type MouvementModalProps = {
  typePoche: Caisse["type_poche"];
  action: "entree" | "sortie" | "transfert";
  labelPoche: string;
  onClose: () => void;
  onSuccess: () => void;
};

const CHAMP = "rounded-xl border border-line bg-card px-3 py-3 text-ink";

// Les catégories de sortie autres que les deux premières sont des dépenses :
// elles passent par le module Dépenses pour figurer dans les rapports.
const AUTRES = { entree: "Autre entrée", sortie: "Autre sortie" };
const DEPENSES = ["Loyer", "Transport", "Électricité", "Marchandise", "Repas"];
const CATEGORIES = {
  entree: [APPORT, AUTRES.entree],
  sortie: [RETRAIT, AUTRES.sortie, ...DEPENSES],
};

const TITRES = { entree: "Faire entrer de l'argent", sortie: "Sortir de l'argent", transfert: "Déplacer de l'argent" };

function ChoixMode({ libelle, valeur, onChange }: { libelle: string; valeur: ModeSaisi; onChange: (mode: ModeSaisi) => void }) {
  const moyens = useMoyens();
  return (
    <label className="flex flex-col gap-1 text-sm text-ink-muted">
      {libelle}
      <select value={valeur} onChange={(event) => onChange(event.target.value as ModeSaisi)} className={CHAMP}>
        {moyens.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

export default function MouvementModal({ typePoche, action, labelPoche, onClose, onSuccess }: MouvementModalProps) {
  const [montant, setMontant] = useState(0);
  const [categorie, setCategorie] = useState(action === "transfert" ? "" : CATEGORIES[action][0]);
  const [mode, setMode] = useState<ModeSaisi>(action === "transfert" ? "mobile_money" : "especes");
  const [vers, setVers] = useState<ModeSaisi>("especes");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const estDepense = action === "sortie" && DEPENSES.includes(categorie);

  function enregistrer() {
    if (action === "transfert") {
      return transferer({ type_poche: typePoche, montant, de: mode, vers, date_mouvement: date });
    }
    if (estDepense) {
      return createDepense({
        libelle: note || categorie,
        categorie,
        montant,
        date_depense: date,
        source: typePoche,
        mode_paiement: mode,
      });
    }
    return createMouvement({
      type_mouvement: action,
      type_poche: typePoche,
      montant,
      motif: note ? `${categorie} — ${note}` : categorie,
      mode_paiement: mode,
      date_mouvement: date,
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!(montant > 0)) {
      setError("Le montant doit être supérieur à 0.");
      return;
    }
    setLoading(true);
    const result = await enregistrer();
    setLoading(false);
    if (result.error) setError(result.error);
    else onSuccess();
  }

  return (
    <Modal title={`${TITRES[action]} — ${labelPoche}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm text-ink-muted">
          Montant (FCFA)
          <NumberField min={0} required value={montant} onChange={setMontant} className={CHAMP} />
        </label>

        {action === "transfert" ? (
          <>
            <ChoixMode libelle="Depuis" valeur={mode} onChange={setMode} />
            <ChoixMode libelle="Vers" valeur={vers} onChange={setVers} />
          </>
        ) : (
          <>
            <label className="flex flex-col gap-1 text-sm text-ink-muted">
              Catégorie
              <select value={categorie} onChange={(event) => setCategorie(event.target.value)} className={CHAMP}>
                {CATEGORIES[action].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            {estDepense && <p className="text-sm text-ink-muted">Enregistré aussi dans vos dépenses.</p>}
            <ChoixMode libelle="Moyen de paiement" valeur={mode} onChange={setMode} />
            <label className="flex flex-col gap-1 text-sm text-ink-muted">
              Précision (facultative)
              <input type="text" value={note} onChange={(event) => setNote(event.target.value)} className={CHAMP} />
            </label>
          </>
        )}

        <label className="flex flex-col gap-1 text-sm text-ink-muted">
          Date
          <input type="date" required value={date} onChange={(event) => setDate(event.target.value)} className={CHAMP} />
        </label>

        {error && <p className="text-sm text-status-impaye">{error}</p>}

        <div className="sticky bottom-0 -mx-6 flex flex-col gap-2 bg-card px-6 pt-3 pb-4">
          <button type="submit" disabled={loading} className="w-full rounded-xl bg-accent px-3 py-3 font-medium text-white disabled:opacity-50">
            {loading ? "Enregistrement..." : "Confirmer"}
          </button>
          <button type="button" onClick={onClose} className="w-full rounded-xl bg-secondary px-3 py-3 font-medium text-ink">
            Annuler
          </button>
        </div>
      </form>
    </Modal>
  );
}
