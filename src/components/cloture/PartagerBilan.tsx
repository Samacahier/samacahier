"use client";

export default function PartagerBilan({ texte }: { texte: string }) {
  async function partager() {
    // Partage du téléphone quand il existe, WhatsApp sinon.
    if (navigator.share) {
      await navigator.share({ text: texte }).catch(() => {});
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(texte)}`, "_blank", "noopener,noreferrer");
  }

  return (
    <button type="button" onClick={partager} className="min-h-12 rounded-xl bg-secondary px-4 font-medium text-ink">
      Partager
    </button>
  );
}
