import { NextResponse, type NextRequest } from "next/server";
import writeExcelFile from "write-excel-file/node";
import { lireFiltre, listActivite, versCsv, versExcel } from "@/lib/admin/activite";

// Export de la liste filtrée (CSV ou Excel), pour les campagnes de relance.
// /admin/* est réservé aux admins par le proxy, et la fonction SQL refuse
// elle-même tout appelant non admin.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const filtre = lireFiltre(params.get("filtre") ?? undefined);
  const excel = params.get("format") === "xlsx";

  try {
    const { lignes, autorise } = await listActivite({
      filtre,
      recherche: params.get("q") ?? undefined,
      limite: 10000,
      decalage: 0,
    });
    if (!autorise) return NextResponse.json({ erreur: "Export non autorisé" }, { status: 403 });
    const jour = new Date().toISOString().slice(0, 10);
    const corps = excel
      ? new Uint8Array(await writeExcelFile(versExcel(lignes)).toBuffer())
      : versCsv(lignes);
    return new NextResponse(corps, {
      headers: {
        "Content-Type": excel
          ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          : "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="commercants-${filtre}-${jour}.${excel ? "xlsx" : "csv"}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ erreur: "Export impossible" }, { status: 403 });
  }
}
