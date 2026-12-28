// Vignette d'un produit : sa photo, ou l'initiale de son nom à défaut.
type PhotoProduitProps = {
  url: string | null | undefined;
  nom: string;
  taille?: "sm" | "md" | "lg";
};

const TAILLES = {
  sm: "h-10 w-10 rounded-lg text-sm",
  md: "h-14 w-14 rounded-xl text-lg",
  lg: "h-24 w-24 rounded-2xl text-3xl",
};

export default function PhotoProduit({ url, nom, taille = "sm" }: PhotoProduitProps) {
  return (
    <span
      className={`flex shrink-0 items-center justify-center overflow-hidden bg-secondary font-semibold text-accent-dark ${TAILLES[taille]}`}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" />
      ) : (
        (nom.trim().charAt(0) || "?").toUpperCase()
      )}
    </span>
  );
}
