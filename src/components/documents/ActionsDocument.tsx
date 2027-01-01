"use client";

import { useMoyens } from "@/components/parametres/MoyensProvider";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Modal from "@/components/ui/Modal";
import NumberField from "@/components/ui/NumberField";
import { annulerFacture, convertirDevis, supprimerDevis } from "@/lib/documents/queries";
import { genererPdf } from "@/lib/documents/pdf";
import type { Paiement } from "@/lib/documents/format";
import type { Client, Commercant, DocumentCommercial, ModePaiementVente, Vente } from "@/types/database";
import { usePeut } from "@/components/equipe/DroitsProvider";

const BOUTON = "min-h-12 rounded-xl px-4 font-medium disabled:opacity-50";
const CHAMP = "min-h-12 rounded-xl border border-line bg-card px-3 text-ink";

type Props = {
  doc: DocumentCommercial;
  commercant: Commercant | null;
  paiement: Paiement | null;
  facture: { id: string; numero: string } | null;
  clients: Client[];
};

export default function ActionsDocument({ doc, commercant, paiement, facture, clients }: Props) {
  const corrige = usePeut()("corriger");
  const router = useRouter();
  const [conversion, setConversion] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function telecharger(fichier: File) {
    const lien = document.createElement("a");
    lien.href = URL.createObjectURL(fichier);
    lien.download = fichier.name;
    lien.click();
    URL.revokeObjectURL(lien.href);
  }

  async function exporter(partager: boolean) {
    setError(null);
    setOccupe(true);
    try {
      const fichier = await genererPdf(doc, commercant, paiement);
      // Sans partage de fichiers (ordinateur), le PDF est téléchargé.
      if (partager && navigator.canShare?.({ files: [fichier] })) {
        await navigator.share({ files: [fichier], title: doc.numero }).catch(() => {});
      } else {
        telecharger(fichier);
      }
    } catch {
      setError("Le PDF n'a pas pu être créé. Réessayez.");
    }
    setOccupe(false);
  }

  async function agir(question: string, action: () => Promise<{ error: string | null }>, ensuite: () => void) {
    if (!window.confirm(question)) return;
    setOccupe(true);
    const resultat = await action();
    setOccupe(false);
    if (resultat.error) setError(resultat.error);
    else ensuite();
  }

  return (
    <div className="flex flex-col gap-2 print:hidden">
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={occupe} onClick={() => exporter(true)} className={`${BOUTON} bg-accent text-white`}>
          Partager
        </button>
        <button type="button" disabled={occupe} onClick={() => exporter(false)} className={`${BOUTON} bg-secondary text-ink`}>
          Télécharger
        </button>
        <button type="button" onClick={() => window.print()} className={`${BOUTON} bg-secondary text-ink`}>
          Imprimer
        </button>
      </div>

      {doc.type === "devis" &&
        (facture ? (
          <button type="button" onClick={() => router.push(`/documents/${facture.id}`)} className={`${BOUTON} border border-line bg-card text-ink`}>
            Voir la facture {facture.numero}
          </button>
        ) : (
          <button type="button" onClick={() => setConversion(true)} className={`${BOUTON} border border-accent bg-card text-accent-dark`}>
            Transformer en facture
          </button>
        ))}

      {doc.type === "devis" && !facture && (
        <button
          type="button"
          disabled={occupe}
          onClick={() => agir("Supprimer ce devis ?", () => supprimerDevis(doc.id), () => router.push("/documents"))}
          className="min-h-12 text-status-impaye underline"
        >
          Supprimer le devis
        </button>
      )}
      {corrige && doc.type === "facture" && !doc.annulee && (
        <button
          type="button"
          disabled={occupe}
          onClick={() =>
            agir("Annuler cette facture ? La vente reste enregistrée.", () => annulerFacture(doc.id), () => router.refresh())
          }
          className="min-h-12 text-status-impaye underline"
        >
          Annuler la facture
        </button>
      )}

      {error && <p className="text-sm text-status-impaye">{error}</p>}

      {conversion && (
        <Modal title="Transformer en facture" onClose={() => setConversion(false)}>
          <Conversion doc={doc} clients={clients} />
        </Modal>
      )}
    </div>
  );
}

function Conversion({ doc, clients }: { doc: DocumentCommercial; clients: Client[] }) {
  const router = useRouter();
  const [statut, setStatut] = useState<Vente["statut"]>("paye");
  const [mode, setMode] = useState<ModePaiementVente>("especes");
  const [encaisse, setEncaisse] = useState(0);
  const moyens = useMoyens();
  const [clientId, setClientId] = useState(doc.client_id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    const resultat = await convertirDevis(doc.id, {
      statut,
      mode_paiement: mode,
      montant_encaisse: encaisse,
      client_id: clientId || null,
    });
    setLoading(false);
    if (resultat.error) setError(resultat.error);
    else router.push(`/documents/${resultat.id}`);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <p className="text-sm text-ink-muted">La vente sera enregistrée et le stock mis à jour.</p>
      <label className="flex flex-col gap-1 text-sm text-ink-muted">
        Paiement
        <select value={statut} onChange={(e) => setStatut(e.target.value as Vente["statut"])} className={CHAMP}>
          <option value="paye">Payé</option>
          <option value="credit">À crédit</option>
          <option value="impaye">Impayé</option>
        </select>
      </label>
      {statut !== "impaye" && (
        <label className="flex flex-col gap-1 text-sm text-ink-muted">
          Moyen de paiement
          <select value={mode} onChange={(e) => setMode(e.target.value as ModePaiementVente)} className={CHAMP}>
            {moyens.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      {statut === "credit" && (
        <label className="flex flex-col gap-1 text-sm text-ink-muted">
          Déjà payé (FCFA)
          <NumberField min={0} value={encaisse} onChange={setEncaisse} className={CHAMP} />
        </label>
      )}
      {statut !== "paye" && !doc.client_id && (
        <label className="flex flex-col gap-1 text-sm text-ink-muted">
          Client (à créer dans « Clients » s&apos;il manque)
          <select required value={clientId} onChange={(e) => setClientId(e.target.value)} className={CHAMP}>
            <option value="">Choisir</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
              </option>
            ))}
          </select>
        </label>
      )}
      {error && <p className="text-sm text-status-impaye">{error}</p>}
      <button type="submit" disabled={loading} className={`${BOUTON} bg-accent text-white`}>
        {loading ? "Enregistrement..." : "Créer la facture"}
      </button>
    </form>
  );
}
