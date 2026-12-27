import { NextResponse, type NextRequest } from "next/server";
import { lireFiltre, listActivite, versCsv } from "@/lib/admin/activite";

// Export CSV (ouvrable dans Excel) de la liste filtrée, pour les campagnes de
// relance. /admin/* est réservé aux admins par le proxy, et la fonction SQL
// refuse elle-même tout appelant non admin.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const filtre = lireFiltre(params.get("filtre") ?? undefined);

  try {
    const { lignes, autorise } = await listActivite({
      filtre,
      recherche: params.get("q") ?? undefined,
      limite: 10000,
      decalage: 0,
    });
    if (!autorise) return NextResponse.json({ erreur: "Export non autorisé" }, { status: 403 });
    const jour = new Date().toISOString().slice(0, 10);
    return new NextResponse(versCsv(lignes), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="commercants-${filtre}-${jour}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ erreur: "Export impossible" }, { status: 403 });
  }
}
