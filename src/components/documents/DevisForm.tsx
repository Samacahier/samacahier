"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import NumberField from "@/components/ui/NumberField";
import ProduitPicker from "@/components/ventes/ProduitPicker";
import { ajouterPack, ajouterProduit, sousTotal, type LignePanier } from "@/lib/ventes/panier";
import { creerDevis } from "@/lib/documents/queries";
import type { Client, Pack, Stock } from "@/types/database";

const CHAMP = "min-h-12 w-full rounded-xl border border-line bg-card px-3 text-ink";

export default function DevisForm({ produits, packs, clients }: { produits: Stock[]; packs: Pack[]; clients: Client[] }) {
  const router = useRouter();
  const [lignes, setLignes] = useState<LignePanier[]>([]);
  const [clientId, setClientId] = useState("");
  const [nom, setNom] = useState("");
  const [telephone, setTelephone] = useState("");
  const [remise, setRemise] = useState(0);
  const [validite, setValidite] = useState(15);
  const [observations, setObservations] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const total = sousTotal(lignes) - remise;
  const auPanier = new Map(
    lignes.flatMap((l) => {
      const id = l.produit_id ?? l.pack_id;
      return id ? [[id, l.quantite] as const] : [];
    }),
  );
  const changer = (index: number, champs: Partial<LignePanier>) =>
    setLignes((liste) => liste.map((l, i) => (i === index ? { ...l, ...champs } : l)));

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    const resultat = await creerDevis({
      client_id: clientId || null,
      client_nom: nom,
      client_telephone: telephone || null,
      remise,
      validite_jours: validite,
      observations,
      lignes,
    });
    if (resultat.error) {
      setError(resultat.error);
      setLoading(false);
      return;
    }
    router.push(`/documents/${resultat.id}`);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {clients.length > 0 && (
        <label className="flex flex-col gap-1 text-sm text-ink-muted">
          Client existant (facultatif)
          <select
            value={clientId}
            onChange={(event) => {
              const choisi = clients.find((c) => c.id === event.target.value);
              setClientId(choisi?.id ?? "");
              if (!choisi) return;
              setNom(choisi.nom);
              setTelephone(choisi.telephone ?? "");
            }}
            className={CHAMP}
          >
            <option value="">Aucun</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm text-ink-muted">
          Nom du client
          <input
            required
            value={nom}
            onChange={(event) => {
              setNom(event.target.value);
              setClientId("");
            }}
            className={CHAMP}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-ink-muted">
          Téléphone
          <input type="tel" value={telephone} onChange={(event) => setTelephone(event.target.value)} className={CHAMP} />
        </label>
      </div>

      <div className="flex flex-col gap-1 text-sm text-ink-muted">
        Touchez les produits
        <ProduitPicker produits={produits} packs={packs} onAjouterPack={(p) => setLignes((l) => ajouterPack(l, p))} auPanier={auPanier} onAjouter={(p) => setLignes((l) => ajouterProduit(l, p))} />
      </div>

      <ul className="flex flex-col gap-2">
        {lignes.map((ligne, index) => (
          <li key={index} className="flex flex-col gap-2 rounded-xl border border-line p-3">
            <input
              aria-label="Désignation"
              required
              placeholder="Désignation"
              value={ligne.description}
              onChange={(event) => changer(index, { description: event.target.value })}
              className={CHAMP}
            />
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-sm text-ink-muted">
                Quantité
                <NumberField min={0} value={ligne.quantite} onChange={(quantite) => changer(index, { quantite })} className={CHAMP} />
              </label>
              <label className="flex flex-col gap-1 text-sm text-ink-muted">
                Prix unitaire
                <NumberField min={0} value={ligne.prix_unitaire} onChange={(prix_unitaire) => changer(index, { prix_unitaire })} className={CHAMP} />
              </label>
            </div>
            <button type="button" onClick={() => setLignes((l) => l.filter((_, i) => i !== index))} className="min-h-12 self-start text-sm text-status-impaye underline">
              Retirer
            </button>
          </li>
        ))}
      </ul>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm text-ink-muted">
          Remise (FCFA)
          <NumberField min={0} value={remise} onChange={setRemise} className={CHAMP} />
        </label>
        <label className="flex flex-col gap-1 text-sm text-ink-muted">
          Valable (jours)
          <NumberField min={1} value={validite} onChange={setValidite} className={CHAMP} />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm text-ink-muted">
        Observations (facultatif)
        <textarea rows={3} value={observations} onChange={(event) => setObservations(event.target.value)} className={`${CHAMP} py-2`} />
      </label>

      <p className="text-xl font-semibold text-ink">Total : {total.toLocaleString("fr-FR")} FCFA</p>
      {error && <p className="text-sm text-status-impaye">{error}</p>}
      <button type="submit" disabled={loading || lignes.length === 0} className="min-h-12 rounded-xl bg-accent font-medium text-white disabled:opacity-50">
        {loading ? "Enregistrement..." : "Créer le devis"}
      </button>
    </form>
  );
}
