// Fabrique le PDF dans le navigateur : la bibliothèque n'est chargée qu'à la demande.
import { dateFr, finValidite, montant, type Paiement } from "./format";
import type { Commercant, DocumentCommercial } from "@/types/database";

const MARGE = 15;
const DROITE = 210 - MARGE;
const BAS = 280;

// Un logo illisible ne doit pas empêcher d'envoyer le document.
async function chargerLogo(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

export async function genererPdf(doc: DocumentCommercial, commerce: Commercant | null, paiement: Paiement | null): Promise<File> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF();
  let y = MARGE;

  const ligne = (texte: string, x = MARGE, taille = 10, gras = false, droite = false) => {
    pdf.setFont("helvetica", gras ? "bold" : "normal");
    pdf.setFontSize(taille);
    pdf.text(texte, x, y, droite ? { align: "right" } : undefined);
  };
  const avancer = (hauteur: number) => {
    y += hauteur;
    if (y > BAS) {
      pdf.addPage();
      y = MARGE;
    }
  };

  const logo = commerce?.logo_url ? await chargerLogo(commerce.logo_url) : null;
  if (logo) {
    const hauteur = 22;
    const largeur = Math.min(45, (logo.width / logo.height) * hauteur);
    const toile = document.createElement("canvas");
    toile.width = logo.width;
    toile.height = logo.height;
    toile.getContext("2d")?.drawImage(logo, 0, 0);
    pdf.addImage(toile.toDataURL("image/png"), "PNG", DROITE - largeur, y, largeur, hauteur);
  }

  avancer(5);
  ligne(commerce?.nom_commerce ?? "Commerce", MARGE, 15, true);
  const coordonnees = [
    commerce?.activite,
    [commerce?.adresse, commerce?.ville_region].filter(Boolean).join(", "),
    commerce?.telephone_pro ?? commerce?.telephone,
    commerce?.email_pro,
    [commerce?.ninea && `NINEA ${commerce.ninea}`, commerce?.rccm && `RCCM ${commerce.rccm}`].filter(Boolean).join(" · "),
  ].filter((texte): texte is string => Boolean(texte));
  for (const texte of coordonnees) {
    avancer(5);
    ligne(texte);
  }

  avancer(14);
  ligne(`${doc.type === "devis" ? "DEVIS" : "FACTURE"} ${doc.numero}${doc.annulee ? " — ANNULÉE" : ""}`, MARGE, 16, true);
  avancer(7);
  ligne(`Date : ${dateFr(doc.date_emission)}`);
  const validite = finValidite(doc.date_emission, doc.validite_jours);
  if (validite) {
    avancer(5);
    ligne(`Valable jusqu'au ${dateFr(validite)}`);
  }
  avancer(5);
  ligne(`Client : ${doc.client_nom}${doc.client_telephone ? ` — ${doc.client_telephone}` : ""}`);

  avancer(12);
  ligne("Désignation", MARGE, 10, true);
  ligne("Qté", 115, 10, true, true);
  ligne("Prix unitaire", 155, 10, true, true);
  ligne("Sous-total", DROITE, 10, true, true);
  avancer(2);
  pdf.line(MARGE, y, DROITE, y);

  for (const article of doc.lignes) {
    avancer(6);
    const nom: string[] = pdf.splitTextToSize(article.description, 88);
    ligne(nom[0]);
    ligne(String(article.quantite), 115, 10, false, true);
    ligne(montant(article.prix_unitaire), 155, 10, false, true);
    ligne(montant(article.quantite * article.prix_unitaire), DROITE, 10, false, true);
    for (const suite of nom.slice(1)) {
      avancer(5);
      ligne(suite);
    }
  }

  avancer(3);
  pdf.line(MARGE, y, DROITE, y);
  const totaux: [string, number, boolean][] = [
    ...(doc.remise > 0
      ? ([["Sous-total", doc.total + doc.remise, false], ["Remise", -doc.remise, false]] as [string, number, boolean][])
      : []),
    ["Total", doc.total, true],
    ...(paiement ? ([["Déjà payé", paiement.encaisse, false], ["Reste à payer", paiement.reste, true]] as [string, number, boolean][]) : []),
  ];
  for (const [libelle, valeur, gras] of totaux) {
    avancer(6);
    ligne(libelle, 120, 10, gras);
    ligne(montant(valeur), DROITE, 10, gras, true);
  }
  if (paiement) {
    avancer(7);
    ligne(`Paiement : ${paiement.libelle}`, 120, 10, true);
  }

  if (doc.observations) {
    avancer(10);
    ligne("Observations", MARGE, 10, true);
    for (const texte of pdf.splitTextToSize(doc.observations, DROITE - MARGE) as string[]) {
      avancer(5);
      ligne(texte);
    }
  }

  return new File([pdf.output("blob")], `${doc.numero}.pdf`, { type: "application/pdf" });
}
