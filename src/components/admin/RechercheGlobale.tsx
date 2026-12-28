"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { rechercherBoutiques } from "@/lib/admin/recherche-actions";
import {
  LONGUEUR_MIN_RECHERCHE,
  estIdentifiant,
  nettoyerRecherche,
  type ResultatRecherche,
} from "@/lib/admin/recherche";

const DELAI_MS = 300;

// Barre du haut : trouve une boutique par nom ou téléphone, ou ouvre sa fiche
// directement quand on colle son identifiant. Affichée aux seuls rôles qui ont
// boutiques.voir ; l'action serveur et la base revérifient le droit.
export default function RechercheGlobale() {
  const router = useRouter();
  const listeId = useId();
  const conteneur = useRef<HTMLDivElement>(null);
  const derniereDemande = useRef(0);

  const [saisie, setSaisie] = useState("");
  const [ouvert, setOuvert] = useState(false);
  const [resultats, setResultats] = useState<ResultatRecherche[]>([]);
  const [total, setTotal] = useState(0);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const texte = nettoyerRecherche(saisie);
  const parIdentifiant = estIdentifiant(texte);
  const assezLong = texte.length >= LONGUEUR_MIN_RECHERCHE;

  useEffect(() => {
    if (parIdentifiant || !assezLong) return;
    const demande = ++derniereDemande.current;
    const minuteur = setTimeout(async () => {
      setEnCours(true);
      const reponse = await rechercherBoutiques(texte);
      // Une réponse plus ancienne que la dernière frappe est ignorée.
      if (demande !== derniereDemande.current) return;
      setEnCours(false);
      if ("error" in reponse) {
        setErreur(reponse.error);
        setResultats([]);
        setTotal(0);
        return;
      }
      setErreur(null);
      setResultats(reponse.resultats);
      setTotal(reponse.total);
    }, DELAI_MS);
    return () => clearTimeout(minuteur);
  }, [texte, parIdentifiant, assezLong]);

  useEffect(() => {
    function fermerSiExterieur(evenement: MouseEvent) {
      if (!conteneur.current?.contains(evenement.target as Node)) setOuvert(false);
    }
    document.addEventListener("mousedown", fermerSiExterieur);
    return () => document.removeEventListener("mousedown", fermerSiExterieur);
  }, []);

  function aller(href: string) {
    setOuvert(false);
    setSaisie("");
    router.push(href);
  }

  function valider(evenement: React.FormEvent) {
    evenement.preventDefault();
    if (parIdentifiant) return aller(`/admin/commercants/${texte}`);
    if (assezLong) aller(`/admin/utilisateurs?q=${encodeURIComponent(texte)}`);
  }

  const panneauVisible = ouvert && (parIdentifiant || assezLong);

  return (
    <div ref={conteneur} className="relative w-full max-w-xl">
      <form onSubmit={valider} role="search">
        <label htmlFor={`${listeId}-champ`} className="sr-only">
          Rechercher une boutique
        </label>
        <div className="flex items-center gap-2 rounded-xl border border-line bg-page px-3 py-2">
          <Search className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden />
          <input
            id={`${listeId}-champ`}
            type="search"
            autoComplete="off"
            placeholder="Boutique, téléphone (77 123 45 67) ou identifiant"
            value={saisie}
            onChange={(evenement) => {
              setSaisie(evenement.target.value);
              setOuvert(true);
            }}
            onFocus={() => setOuvert(true)}
            onKeyDown={(evenement) => {
              if (evenement.key === "Escape") setOuvert(false);
            }}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={panneauVisible}
            aria-controls={listeId}
            className="w-full bg-transparent text-ink outline-none placeholder:text-ink-muted"
          />
        </div>
      </form>

      {panneauVisible && (
        <div
          id={listeId}
          className="absolute inset-x-0 top-full z-40 mt-1 overflow-hidden rounded-xl border border-line bg-card shadow-lg"
        >
          {parIdentifiant ? (
            <button
              type="button"
              onClick={() => aller(`/admin/commercants/${texte}`)}
              className="block w-full px-4 py-3 text-left text-sm text-ink hover:bg-page"
            >
              Ouvrir la fiche de cet identifiant
            </button>
          ) : erreur ? (
            <p className="px-4 py-3 text-sm text-ink-muted">{erreur}</p>
          ) : enCours && resultats.length === 0 ? (
            <p className="px-4 py-3 text-sm text-ink-muted">Recherche…</p>
          ) : resultats.length === 0 ? (
            <p className="px-4 py-3 text-sm text-ink-muted">Aucune boutique ne correspond.</p>
          ) : (
            <>
              <ul>
                {resultats.map((boutique) => (
                  <li key={boutique.id}>
                    <Link
                      href={`/admin/commercants/${boutique.id}`}
                      onClick={() => {
                        setOuvert(false);
                        setSaisie("");
                      }}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-page"
                    >
                      <span className="truncate font-medium text-ink">{boutique.nom}</span>
                      <span className="shrink-0 text-ink-muted">
                        {boutique.telephone ?? "—"}
                        {!boutique.actif && " · suspendue"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              {total > resultats.length && (
                <Link
                  href={`/admin/utilisateurs?q=${encodeURIComponent(texte)}`}
                  onClick={() => setOuvert(false)}
                  className="block border-t border-line px-4 py-2.5 text-sm font-medium text-accent hover:bg-page"
                >
                  Voir les {total} résultats
                </Link>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
