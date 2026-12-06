// Aides de réponse : JSON + en-têtes CORS (l'app web de test tourne sur
// http://localhost:8081, d'où l'origine « * » et la réponse au préalable OPTIONS).

export const entetesCors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(corps: unknown, statut = 200): Response {
  return new Response(JSON.stringify(corps), {
    status: statut,
    headers: { ...entetesCors, "Content-Type": "application/json" },
  });
}

export function erreur(code: string, statut: number, extra: Record<string, unknown> = {}): Response {
  return json({ erreur: code, ...extra }, statut);
}

export function preflight(): Response {
  return new Response(null, { status: 204, headers: entetesCors });
}
