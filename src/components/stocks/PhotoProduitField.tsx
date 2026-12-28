"use client";

import { useEffect, useMemo, useState } from "react";
import PhotoProduit from "@/components/stocks/PhotoProduit";
import { ACCEPT_IMAGE, validerImage } from "@/lib/utils/image";
import { reduirePhoto } from "@/lib/utils/photo-produit";

// Choix de la photo dans le formulaire produit : ajouter, changer, retirer.
// La photo est réduite tout de suite (aperçu fidèle à ce qui sera envoyé) ;
// l'envoi réel se fait à l'enregistrement du produit.
export type ChoixPhoto =
  | { type: "inchangee" }
  | { type: "nouvelle"; photo: Blob }
  | { type: "retiree" };

type PhotoProduitFieldProps = {
  photoActuelle: string | null;
  nom: string;
  choix: ChoixPhoto;
  onChange: (choix: ChoixPhoto) => void;
};

export default function PhotoProduitField({ photoActuelle, nom, choix, onChange }: PhotoProduitFieldProps) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [preparation, setPreparation] = useState(false);

  // URL temporaire de l'aperçu, libérée quand la photo change.
  const apercu = useMemo(
    () => (choix.type === "nouvelle" ? URL.createObjectURL(choix.photo) : null),
    [choix],
  );
  useEffect(
    () => () => {
      if (apercu) URL.revokeObjectURL(apercu);
    },
    [apercu],
  );

  async function choisir(fichier: File | undefined) {
    if (!fichier) return;
    const probleme = validerImage(fichier);
    if (probleme) {
      setErreur(probleme);
      return;
    }
    setErreur(null);
    setPreparation(true);
    onChange({ type: "nouvelle", photo: await reduirePhoto(fichier) });
    setPreparation(false);
  }

  const affichee = choix.type === "nouvelle" ? apercu : choix.type === "retiree" ? null : photoActuelle;

  return (
    <div className="flex items-center gap-4">
      <PhotoProduit url={affichee} nom={nom || "?"} taille="lg" />
      <div className="flex flex-col items-start gap-1.5 text-sm">
        <label className="inline-block cursor-pointer rounded-lg border border-line bg-secondary px-3.5 py-2 font-semibold text-ink">
          {preparation ? "Préparation…" : affichee ? "Changer la photo" : "Ajouter une photo"}
          <input
            type="file"
            accept={ACCEPT_IMAGE}
            className="hidden"
            disabled={preparation}
            onChange={(event) => {
              void choisir(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
        {affichee && (
          <button
            type="button"
            onClick={() => onChange(photoActuelle ? { type: "retiree" } : { type: "inchangee" })}
            className="text-status-impaye underline"
          >
            Retirer la photo
          </button>
        )}
        {erreur ? (
          <p className="text-status-impaye">{erreur}</p>
        ) : (
          <p className="text-[11.5px] text-ink-muted">Facultatif — aide à reconnaître le produit.</p>
        )}
      </div>
    </div>
  );
}
