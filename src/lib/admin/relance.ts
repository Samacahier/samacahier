// Relance WhatsApp d'une boutique qui n'a jamais vendu : simple lien wa.me
// ouvert par le membre de l'équipe, aucun appel à un service tiers.

// Numéro sénégalais : indicatif 221 + 9 chiffres (mobiles 7x, fixes 33).
// Accepte « 77 123 45 67 », « +221 77 123 45 67 », « 221771234567 »,
// « 00221771234567 », « 0771234567 ». Renvoie « 221XXXXXXXXX » ou null.
export function normaliserTelephoneSenegal(saisie: string | null | undefined): string | null {
  if (typeof saisie !== "string") return null;
  let chiffres = saisie.replace(/\D/g, "");
  if (chiffres.startsWith("00")) chiffres = chiffres.slice(2);
  if (chiffres.length === 12 && chiffres.startsWith("221")) chiffres = chiffres.slice(3);
  if (chiffres.length === 10 && chiffres.startsWith("0")) chiffres = chiffres.slice(1);
  return /^[37]\d{8}$/.test(chiffres) ? `221${chiffres}` : null;
}

// Message sans aucun montant ni donnée commerciale.
export function messageRelance(nomCommerce: string): string {
  return (
    `Bonjour, ici l'équipe Sama Cahier. Votre boutique « ${nomCommerce} » est bien créée, ` +
    "mais aucune vente n'y est encore enregistrée. Voulez-vous de l'aide pour noter votre " +
    "première vente ? Répondez à ce message, on vous guide pas à pas."
  );
}

// Premier numéro utilisable parmi ceux donnés, ou null.
export function lienRelanceWhatsapp(
  telephones: (string | null | undefined)[],
  nomCommerce: string,
): string | null {
  const numero = telephones.map(normaliserTelephoneSenegal).find((n) => n !== null);
  if (!numero) return null;
  return `https://wa.me/${numero}?text=${encodeURIComponent(messageRelance(nomCommerce))}`;
}
