"use client";

import { use, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { estMembreEquipe } from "@/lib/admin/equipe";
import ConnexionApplication from "@/components/auth/ConnexionApplication";
import AuthShell from "@/components/auth/AuthShell";
import Turnstile, { captchaActif, MESSAGE_CAPTCHA_MANQUANT } from "@/components/auth/Turnstile";
import { identifiantConnexion } from "@/lib/equipe/droits";

const MESSAGE_COMPTE_DESACTIVE = "Ce compte a été désactivé. Contactez l'administrateur.";
const MESSAGE_ACCES_COUPE = "Votre accès a été coupé. Demandez au responsable de la boutique.";

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ compte?: string }>;
}) {
  const router = useRouter();
  // ?compte=desactive : renvoyé par le proxy quand une session ouverte
  // appartient à un compte désactivé. On ferme alors cette session.
  const compteDesactive = use(searchParams).compte === "desactive";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(
    compteDesactive ? MESSAGE_COMPTE_DESACTIVE : null,
  );
  const [loading, setLoading] = useState(false);
  const [avecApplication, setAvecApplication] = useState(false);
  const [jetonCaptcha, setJetonCaptcha] = useState<string | null>(null);
  const [cleCaptcha, setCleCaptcha] = useState(0);

  useEffect(() => {
    if (compteDesactive) void createClient().auth.signOut();
  }, [compteDesactive]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (captchaActif && !jetonCaptcha) {
      setError(MESSAGE_CAPTCHA_MANQUANT);
      return;
    }
    setLoading(true);

    const supabase = createClient();
    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email: identifiantConnexion(email),
      password,
      options: { captchaToken: jetonCaptcha ?? undefined },
    });
    // Un jeton CAPTCHA ne sert qu'une fois : on en redemande un.
    setJetonCaptcha(null);
    setCleCaptcha((n) => n + 1);

    if (signInError || !data.user) {
      // Compte désactivé = banni dans Supabase Auth ("User is banned").
      const banni = /banned/i.test(signInError?.message ?? "");
      setError(banni ? MESSAGE_COMPTE_DESACTIVE : (signInError?.message ?? "Connexion impossible."));
      setLoading(false);
      return;
    }

    // Un membre de l'équipe n'a pas de boutique : on l'envoie vers l'admin.
    const { data: role, error: erreurRole } = await supabase.rpc("role_equipe");
    if (estMembreEquipe(role, erreurRole)) {
      router.push("/admin/vue-ensemble");
      router.refresh();
      return;
    }

    // Vérifié ici et pas seulement par le proxy : celui-ci renvoie sur cette même
    // page, qui resterait sur « Connexion... » sans message.
    const { data: employe } = await supabase
      .from("equipe_boutique")
      .select("commercant_id, actif")
      .eq("user_id", data.user.id)
      .maybeSingle();
    if (employe && !employe.actif) {
      await supabase.auth.signOut();
      setError(MESSAGE_ACCES_COUPE);
      setLoading(false);
      return;
    }

    const { data: commercant } = await supabase
      .from("commercants")
      .select("actif")
      .eq("id", employe?.commercant_id ?? data.user.id)
      .single();

    if (commercant && !commercant.actif) {
      await supabase.auth.signOut();
      setError(MESSAGE_COMPTE_DESACTIVE);
      setLoading(false);
      return;
    }

    router.push("/dashboard");
    router.refresh();
  }

  return (
    <AuthShell
      eyebrow="Content de vous revoir"
      titre="Connexion"
      sousTitre="Retrouvez votre commerce et vos données."
      brandTitre="Le cahier de votre commerce ne se perd plus."
      brandBullets={[
        { mark: "✓", texte: "Vos ventes, dépenses et stock, au même endroit" },
        { mark: "✓", texte: "Vos données réservées à votre commerce" },
        { mark: "✓", texte: "Accessible depuis n'importe quel téléphone" },
      ]}
      footer={
        <>
          Pas encore de compte ?{" "}
          <Link href="/register" className="font-semibold text-accent-dark underline">
            Créer un compte
          </Link>
        </>
      }
    >
      <button
        type="button"
        onClick={() => setAvecApplication((v) => !v)}
        className="mb-4 min-h-12 w-full rounded-xl border border-line px-3 py-2 text-sm font-semibold text-accent-dark"
      >
        {avecApplication ? "Se connecter avec un email" : "J'utilise l'application sur mon téléphone"}
      </button>

      {avecApplication ? (
        <ConnexionApplication />
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1 text-sm text-ink-muted">
            Email ou numéro (employé)
            <input
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="rounded-xl border border-line bg-card px-3 py-2 text-ink"
            />
          </label>

          <label className="flex flex-col gap-1 text-sm text-ink-muted">
            Mot de passe
            <input
              type="password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="rounded-xl border border-line bg-card px-3 py-2 text-ink"
            />
          </label>

          <Turnstile key={cleCaptcha} onJeton={setJetonCaptcha} />

          {error && <p className="text-sm text-status-impaye">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="rounded-xl bg-accent px-3 py-2 font-medium text-white disabled:opacity-50"
          >
            {loading ? "Connexion..." : "Se connecter"}
          </button>

          <Link
            href="/forgot-password"
            className="text-center text-sm font-semibold text-accent-dark underline"
          >
            Mot de passe oublié ?
          </Link>
        </form>
      )}
    </AuthShell>
  );
}
