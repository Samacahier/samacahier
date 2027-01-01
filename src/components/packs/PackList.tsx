"use client";

import { useState, type FormEvent } from "react";
import Modal from "@/components/ui/Modal";
import NumberField from "@/components/ui/NumberField";
import { activerPack, enregistrerPack, supprimerPack } from "@/lib/packs/queries";
import { packsPossibles } from "@/lib/ventes/panier";
import type { Pack, Stock } from "@/types/database";

const CHAMP = "min-h-12 w-full rounded-xl border border-line bg-card px-3 text-ink";

export default function PackList({ packs, produits }: { packs: Pack[]; produits: Stock[] }) {
  // null : fermé ; "nouveau" ou l'identifiant du pack modifié.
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
        <h1 className="text-2xl font-semibold text-ink">Packs</h1>
        <button type="button" onClick={() => setOuvert("nouveau")} disabled={produits.length < 2} className="min-h-12 rounded-xl bg-accent px-4 font-medium text-white disabled:opacity-50">
          Nouveau pack
        </button>
      </div>
      {produits.length < 2 && <p className="text-sm text-ink-muted">Ajoutez au moins deux produits au stock pour composer un pack.</p>}
      {error && <p className="text-sm text-status-impaye">{error}</p>}

      {packs.length === 0 ? (
        <p className="text-sm text-ink-muted">Aucun pack.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {packs.map((pack) => (
            <li key={pack.id} className="rounded-2xl bg-card p-4">
              <div className="flex justify-between gap-3">
                <span className="font-medium text-ink">
                  {pack.nom}
                  {!pack.actif && <span className="text-sm text-status-impaye"> · Désactivé</span>}
                </span>
                <span className="shrink-0 font-medium text-ink">{pack.prix.toLocaleString("fr-FR")} FCFA</span>
              </div>
              <p className="text-sm text-ink-muted">{pack.composants.map((c) => `${c.quantite} × ${c.nom}`).join(", ")}</p>
              <p className="text-sm text-ink-muted">En stock pour {packsPossibles(pack, produits)} pack(s)</p>
              <div className="mt-2 flex flex-wrap gap-4 text-sm">
                <button type="button" onClick={() => setOuvert(pack.id)} className="min-h-12 underline">
                  Modifier
                </button>
                <button type="button" onClick={() => agir(() => activerPack(pack.id, !pack.actif))} className="min-h-12 underline">
                  {pack.actif ? "Désactiver" : "Activer"}
                </button>
                <button
                  type="button"
                  onClick={() => window.confirm("Supprimer ce pack ? Les ventes passées ne changent pas.") && agir(() => supprimerPack(pack.id))}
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
        <Modal title={ouvert === "nouveau" ? "Nouveau pack" : "Modifier le pack"} onClose={() => setOuvert(null)}>
          <PackForm pack={packs.find((p) => p.id === ouvert) ?? null} produits={produits} onSuccess={() => setOuvert(null)} />
        </Modal>
      )}
    </div>
  );
}

function PackForm({ pack, produits, onSuccess }: { pack: Pack | null; produits: Stock[]; onSuccess: () => void }) {
  const [nom, setNom] = useState(pack?.nom ?? "");
  const [prix, setPrix] = useState(pack?.prix ?? 0);
  const [quantites, setQuantites] = useState(() => new Map(pack?.composants.map((c) => [c.produit_id, c.quantite]) ?? []));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function changer(id: string, quantite: number | null) {
    setQuantites((actuelles) => {
      const suite = new Map(actuelles);
      if (quantite === null) suite.delete(id);
      else suite.set(id, quantite);
      return suite;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    const resultat = await enregistrerPack(
      pack?.id ?? null,
      { nom, prix },
      [...quantites].map(([produit_id, quantite]) => ({ produit_id, quantite })),
    );
    setLoading(false);
    if (resultat.error) setError(resultat.error);
    else onSuccess();
  }

  const choisis = produits.filter((p) => quantites.has(p.id));

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm text-ink-muted">
        Nom du pack
        <input required value={nom} onChange={(event) => setNom(event.target.value)} className={CHAMP} />
      </label>
      <label className="flex flex-col gap-1 text-sm text-ink-muted">
        Prix du pack (FCFA)
        <NumberField min={0} value={prix} onChange={setPrix} className={CHAMP} />
      </label>
      <label className="flex flex-col gap-1 text-sm text-ink-muted">
        Ajouter un produit
        <select value="" onChange={(event) => event.target.value && changer(event.target.value, 1)} className={CHAMP}>
          <option value="">Choisir</option>
          {produits
            .filter((p) => !quantites.has(p.id))
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.nom_article}
              </option>
            ))}
        </select>
      </label>
      <ul className="flex flex-col gap-2">
        {choisis.map((p) => (
          <li key={p.id} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 text-ink">{p.nom_article}</span>
            <NumberField min={0} value={quantites.get(p.id) ?? 1} onChange={(q) => changer(p.id, q)} className="min-h-12 w-20 rounded-xl border border-line bg-card px-3 text-ink" />
            <button type="button" onClick={() => changer(p.id, null)} className="min-h-12 text-sm text-status-impaye underline">
              Retirer
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="text-sm text-status-impaye">{error}</p>}
      <button type="submit" disabled={loading || choisis.length < 2} className="min-h-12 rounded-xl bg-accent font-medium text-white disabled:opacity-50">
        {loading ? "Enregistrement..." : "Enregistrer le pack"}
      </button>
      {choisis.length < 2 && <p className="text-sm text-ink-muted">Choisissez au moins deux produits.</p>}
    </form>
  );
}
