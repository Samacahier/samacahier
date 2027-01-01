"use client";

export default function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-xl bg-accent px-4 py-2 text-sm font-medium text-white"
    >
      Imprimer / Enregistrer en PDF
    </button>
  );
}
