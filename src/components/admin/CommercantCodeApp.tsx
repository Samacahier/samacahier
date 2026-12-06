"use client";

import { useState } from "react";
import { libererNumeroApp, reinitialiserCodeApp } from "@/lib/commercants/admin-actions";

type CommercantCodeAppProps = {
  commercantId: string;
};

export default function CommercantCodeApp({ commercantId }: CommercantCodeAppProps) {
  const [loading, setLoading] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [resultat, setResultat] = useState<{ code: string; whatsappUrl: string } | null>(null);

  async function handleReinitialiser() {
    if (
      !window.confirm(
        "Réinitialiser le code de l'app ? L'ancien code ne fonctionnera plus. Un code provisoire valable 24 h sera créé.",
      )
    ) {
      return;
    }
    setLoading(true);
    setErreur(null);
    setInfo(null);
    setResultat(null);
    const res = await reinitialiserCodeApp(commercantId);
    setLoading(false);
    if (res.error || !res.code || !res.whatsappUrl) {
      setErreur(res.error ?? "Impossible de réinitialiser le code.");
      return;
    }
    setResultat({ code: res.code, whatsappUrl: res.whatsappUrl });
  }

  async function handleLiberer() {
    if (
      !window.confirm(
        "Libérer le numéro ? Le commerçant ne pourra plus se connecter avec ce numéro et ce code, et le numéro pourra être repris par un autre compte.",
      )
    ) {
      return;
    }
    setLoading(true);
    setErreur(null);
    setInfo(null);
    setResultat(null);
    const res = await libererNumeroApp(commercantId);
    setLoading(false);
    if (res.error) {
      setErreur(res.error);
      return;
    }
    setInfo("Numéro libéré.");
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink-muted">
        Le commerçant a oublié son code ? Générez un code provisoire à lui transmettre.
      </p>

      {resultat && (
        <div className="flex flex-col gap-2 rounded-xl border border-line bg-page p-4">
          <p className="text-sm text-ink-muted">
            Code provisoire (valable 24 h) — il ne sera plus affiché :
          </p>
          <p className="font-mono text-4xl font-semibold tracking-[0.3em] text-ink">
            {resultat.code}
          </p>
          <a
            href={resultat.whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="self-start rounded-xl bg-accent px-4 py-2 font-medium text-white"
          >
            Envoyer par WhatsApp
          </a>
        </div>
      )}

      {erreur && <p className="text-sm text-status-impaye">{erreur}</p>}
      {info && <p className="text-sm text-status-paye">{info}</p>}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleReinitialiser}
          disabled={loading}
          className="rounded-xl bg-accent px-4 py-2 font-medium text-white disabled:opacity-50"
        >
          {loading ? "..." : "Réinitialiser le code de l'app"}
        </button>
        <button
          type="button"
          onClick={handleLiberer}
          disabled={loading}
          className="rounded-xl bg-status-impaye-bg px-4 py-2 font-medium text-status-impaye disabled:opacity-50"
        >
          Libérer le numéro
        </button>
      </div>
    </div>
  );
}
