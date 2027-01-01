import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Sama Cahier",
    short_name: "Sama Cahier",
    description: "Le cahier de votre commerce : ventes, crédits, stock et caisse.",
    lang: "fr",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#3e2417",
    theme_color: "#d97b1e",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
