"use client";

import { useMoyens } from "@/components/parametres/MoyensProvider";
import { useRef, useState, type FormEvent } from "react";
import { createVente, updateVente, type VenteFormInput } from "@/lib/ventes/queries";
import NumberField from "@/components/ui/NumberField";
import AjoutClientRapide from "./AjoutClientRapide";
import type { Client, Pack, Stock, VenteAvecLignes } from "@/types/database";
import { ajouterPack, ajouterProduit, depassements, estUnPack, lignesDeVente, sousTotal, type LignePanier } from "@/lib/ventes/panier";
import ProduitPicker from "@/components/ventes/ProduitPicker";

type VenteFormProps = {
  // Faux : la base refuse une vente qui dépasse le stock.
  venteHorsStock?: boolean;
  vente?: VenteAvecLignes;
  produits: Stock[];
  packs?: Pack[];
  clients: Client[];
  onSuccess: (venteEnregistree: VenteAvecLignes) => void;
  onCancel: () => void;
};

const CHAMP = "rounded-xl border border-line bg-card px-3 py-2 text-ink";

const STATUTS: { value: NonNullable<VenteFormInput["statut"]>; label: string }[] = [
  { value: "paye", label: "Payé" },
  { value: "credit", label: "Crédit" },
  { value: "impaye", label: "Impayé" },
];

const STATUT_BADGE: Record<string, string> = {
  paye: "bg-status-paye-bg text-status-paye",
  credit: "bg-status-credit-bg text-status-credit",
  impaye: "bg-status-impaye-bg text-status-impaye",
};

export default function VenteForm({
  vente,
  produits,
  packs = [],
  clients,
  venteHorsStock = false,
  onSuccess,
  onCancel,
}: VenteFormProps) {
  const lignesInitiales = vente ? lignesDeVente(vente) : [];
  // `cle` suit la ligne à l'écran : sans elle, retirer une ligne mélange les champs.
  const [lignes, setLignes] = useState<(LignePanier & { cle: number })[]>(() =>
    lignesInitiales.map((ligne, cle) => ({ ...ligne, cle })),
  );
  const prochaineCle = useRef(lignesInitiales.length);
  const [remise, setRemise] = useState(vente?.remise ?? 0);
  const [statut, setStatut] = useState<NonNullable<VenteFormInput["statut"]>>(
    vente?.statut ?? "paye",
  );
  const [montantEncaisse, setMontantEncaisse] = useState(vente?.montant_encaisse ?? 0);
  const [modePaiement, setModePaiement] = useState<
    NonNullable<VenteFormInput["mode_paiement"]>
  >(vente?.mode_paiement ?? "especes");
  const moyens = useMoyens(vente?.mode_paiement);
  const [dateVente, setDateVente] = useState(
    vente?.date_vente ?? new Date().toISOString().slice(0, 10),
  );
  const [clientId, setClientId] = useState(vente?.client_id ?? "");
  const [clientsDisponibles, setClientsDisponibles] = useState(clients);
  const [ajoutClientOuvert, setAjoutClientOuvert] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const montantTotal = Math.max(0, sousTotal(lignes) - remise);
  const manquants = depassements(lignes, produits, lignesInitiales);
  const auPanier = new Map<string, number>();
  for (const ligne of lignes) {
    const id = ligne.produit_id ?? ligne.pack_id;
    if (id) auPanier.set(id, (auPanier.get(id) ?? 0) + ligne.quantite);
  }

  function handleAjouter(produit: Stock | null) {
    const cle = prochaineCle.current++;
    setLignes((actuelles) =>
      (ajouterProduit(actuelles, produit) as (LignePanier & { cle?: number })[]).map((l) => ({
        ...l,
        cle: l.cle ?? cle,
      })),
    );
  }

  function handleAjouterPack(pack: Pack) {
    const cle = prochaineCle.current++;
    setLignes((actuelles) =>
      (ajouterPack(actuelles, pack) as (LignePanier & { cle?: number })[]).map((l) => ({ ...l, cle: l.cle ?? cle })),
    );
  }

  function modifierLigne(cle: number, champs: Partial<LignePanier>) {
    setLignes((actuelles) => actuelles.map((l) => (l.cle === cle ? { ...l, ...champs } : l)));
  }

  function handleClientCreated(client: Client) {
    setClientsDisponibles((current) => [...current, client]);
    setClientId(client.id);
    setAjoutClientOuvert(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    const input: VenteFormInput = {
      lignes: lignes.map(({ id, pack_id, produit_id, description, quantite, prix_unitaire }) => ({
        id,
        pack_id,
        produit_id,
        description,
        quantite,
        prix_unitaire,
      })),
      remise,
      statut,
      montant_encaisse: montantEncaisse,
      mode_paiement: modePaiement,
      date_vente: dateVente,
      client_id: clientId || null,
    };

    const result = vente
      ? await updateVente(vente.id, input)
      : await createVente(input);

    setLoading(false);

    if (result.error || !result.vente) {
      setError(result.error ?? "Erreur inattendue.");
      return;
    }

    onSuccess(result.vente);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1 text-sm text-ink-muted">
        Touchez les produits vendus
        <ProduitPicker produits={produits} packs={packs} onAjouterPack={handleAjouterPack} auPanier={auPanier} onAjouter={handleAjouter} />
      </div>

      {lignes.length === 0 ? (
        <p className="text-sm text-ink-muted">Le panier est vide.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {lignes.map((ligne) => (
            <li key={ligne.cle} className="flex flex-col gap-2 rounded-xl border border-line p-2">
              <div className="flex items-center gap-2">
                {ligne.produit_id || estUnPack(ligne) ? (
                  <span className="min-w-0 flex-1 font-medium text-ink">{ligne.description}</span>
                ) : (
                  <input
                    type="text"
                    required
                    value={ligne.description}
                    onChange={(event) => modifierLigne(ligne.cle, { description: event.target.value })}
                    placeholder="Nom de l'article"
                    className={`min-w-0 flex-1 ${CHAMP}`}
                  />
                )}
                <button
                  type="button"
                  onClick={() => setLignes((actuelles) => actuelles.filter((l) => l.cle !== ligne.cle))}
                  className="h-12 w-12 shrink-0 rounded-xl bg-secondary text-lg text-status-impaye"
                  aria-label={`Retirer ${ligne.description || "l'article"}`}
                >
                  ✕
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  Quantité
                  <span className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => modifierLigne(ligne.cle, { quantite: Math.max(1, ligne.quantite - 1) })}
                      className="h-12 w-10 shrink-0 rounded-xl bg-secondary text-lg text-ink"
                      aria-label="Un de moins"
                    >
                      −
                    </button>
                    <NumberField
                      min={0}
                      required
                      value={ligne.quantite}
                      onChange={(quantite) => modifierLigne(ligne.cle, { quantite })}
                      className={`w-full min-w-0 text-center ${CHAMP}`}
                    />
                    <button
                      type="button"
                      onClick={() => modifierLigne(ligne.cle, { quantite: ligne.quantite + 1 })}
                      className="h-12 w-10 shrink-0 rounded-xl bg-secondary text-lg text-ink"
                      aria-label="Un de plus"
                    >
                      +
                    </button>
                  </span>
                </label>
                <label className="flex flex-col gap-1">
                  Prix unitaire
                  <NumberField
                    min={0}
                    required
                    value={ligne.prix_unitaire}
                    onChange={(prix_unitaire) => modifierLigne(ligne.cle, { prix_unitaire })}
                    className={`w-full ${CHAMP}`}
                  />
                </label>
              </div>
              <p className="text-right font-medium text-ink">
                {(ligne.quantite * ligne.prix_unitaire).toLocaleString("fr-FR")} FCFA
              </p>
            </li>
          ))}
        </ul>
      )}

      {manquants.length > 0 && (
        <p role="status" className="text-sm text-status-impaye">
          Stock insuffisant : {manquants.join(", ")}.{" "}
          {venteHorsStock ? "La vente reste possible." : "La vente hors stock est désactivée dans vos paramètres."}
        </p>
      )}

      <div className="flex items-end justify-between gap-3">
        <p className="text-sm text-ink-muted">
          Sous-total : {sousTotal(lignes).toLocaleString("fr-FR")} FCFA
        </p>
        <label className="flex w-32 flex-col gap-1 text-sm text-ink-muted">
          Remise
          <NumberField min={0} value={remise} onChange={setRemise} className={`w-full ${CHAMP}`} />
        </label>
      </div>

      <div className="flex flex-col gap-1 text-sm text-ink-muted">
        <span>Client</span>
        <div className="flex gap-2">
          <select
            value={clientId}
            onChange={(event) => setClientId(event.target.value)}
            className={`min-w-0 flex-1 ${CHAMP}`}
          >
            <option value="">Client comptant</option>
            {clientsDisponibles.map((client) => (
              <option key={client.id} value={client.id}>
                {client.nom}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setAjoutClientOuvert((value) => !value)}
            className="rounded-xl bg-secondary px-3 py-2 font-medium text-ink"
            aria-label="Ajouter un client"
          >
            +
          </button>
        </div>
        {ajoutClientOuvert && (
          <AjoutClientRapide
            onCreated={handleClientCreated}
            onCancel={() => setAjoutClientOuvert(false)}
          />
        )}
      </div>

      <div className="flex flex-col gap-1 text-sm text-ink-muted">
        <span>Statut de la vente</span>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {STATUTS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setStatut(option.value)}
              className={`rounded-xl border px-3 py-2 ${
                statut === option.value
                  ? "border-accent bg-accent text-white"
                  : "border-line text-ink"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm text-ink-muted">
          Montant encaissé
          <NumberField
            min={0}
            disabled={statut !== "credit"}
            value={statut === "credit" ? montantEncaisse : montantTotal}
            onChange={setMontantEncaisse}
            className={`${CHAMP} disabled:bg-page disabled:text-ink-muted`}
          />
        </label>

        <label className="flex flex-col gap-1 text-sm text-ink-muted">
          Mode de paiement
          <select
            value={modePaiement}
            onChange={(event) =>
              setModePaiement(
                event.target.value as NonNullable<VenteFormInput["mode_paiement"]>,
              )
            }
            className={CHAMP}
          >
            {moyens.map((mode) => (
              <option key={mode.value} value={mode.value}>
                {mode.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="flex flex-col gap-1 text-sm text-ink-muted">
        Date
        <input
          type="date"
          required
          value={dateVente}
          onChange={(event) => setDateVente(event.target.value)}
          className={CHAMP}
        />
      </label>

      <div className="flex items-center justify-between border-t border-line pt-3">
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUT_BADGE[statut]}`}
        >
          {STATUTS.find((option) => option.value === statut)?.label}
        </span>
        <p className="text-lg font-semibold text-ink">
          Total : {montantTotal.toLocaleString("fr-FR")}
        </p>
      </div>

      {error && <p className="text-sm text-status-impaye">{error}</p>}

      <div className="sticky bottom-0 -mx-6 flex flex-col gap-2 bg-card px-6 pt-3 pb-4">
        <button
          type="submit"
          disabled={loading || lignes.length === 0}
          className="w-full rounded-xl bg-accent px-3 py-3 font-medium text-white disabled:opacity-50"
        >
          {loading ? "Enregistrement..." : `Enregistrer la vente · ${montantTotal.toLocaleString("fr-FR")} F`}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="w-full rounded-xl bg-secondary px-3 py-3 font-medium text-ink"
        >
          Annuler
        </button>
      </div>
    </form>
  );
}
