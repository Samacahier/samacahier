import type { NextConfig } from "next";

// En-têtes de sécurité HTTP (audit de sécurité 2026-11-08 : aucun n'était
// défini). Appliqués à toutes les pages.
// - frame-ancestors 'none' / X-Frame-Options : interdit d'afficher le site
//   dans une iframe (anti « clickjacking » sur les pages admin et de saisie).
// - base-uri / object-src / form-action : verrous sans impact sur l'app.
// La CSP ne restreint volontairement pas encore les scripts : Next.js,
// Supabase et le CAPTCHA demandent une configuration par nonce, à tester
// dans un navigateur avant de la durcir.
const ENTETES_SECURITE = [
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: ENTETES_SECURITE }];
  },
};

export default nextConfig;
