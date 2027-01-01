"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { connecterAvecApplication } from "@/lib/auth/connexion-web";

const CHAMP = "min-h-12 rounded-xl border border-line bg-card px-3 py-2 text-ink";

export default function ConnexionApplication() {
  const router = useRouter();
  const [telephone, setTelephone] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    const echec = await connecterAvecApplication(telephone, code);
    if (echec) {
      setError(echec);
      setLoading(false);
      return;
    }
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <p className="text-sm text-ink-muted">
        Sur votre téléphone, ouvrez l&apos;application, puis « Plus » et « Ouvrir sur un ordinateur ». Recopiez ici le code affiché.
      </p>

      <label className="flex flex-col gap-1 text-sm text-ink-muted">
        Votre numéro de téléphone
        <input type="tel" autoComplete="tel" required value={telephone} onChange={(e) => setTelephone(e.target.value)} className={CHAMP} />
      </label>

      <label className="flex flex-col gap-1 text-sm text-ink-muted">
        Code à 8 chiffres
        <input
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className={CHAMP}
        />
      </label>

      {error && <p className="text-sm text-status-impaye">{error}</p>}

      <button type="submit" disabled={loading} className="min-h-12 rounded-xl bg-accent px-3 py-2 font-medium text-white disabled:opacity-50">
        {loading ? "Connexion..." : "Se connecter"}
      </button>
    </form>
  );
}
