import { NextResponse } from "next/server";
import { familleConnectee } from "../../../../../lib/familleConnectee";
import { genererPdfFacture } from "../../../../../lib/facturePdf";
import { chargerSignature } from "../../../../../lib/facturesEmises";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

// PDF d'une facture de la famille connectée (et d'aucune autre).
export async function GET(request, { params }) {
  const s = await familleConnectee(request);
  if (s.error) return NextResponse.json({ error: s.error }, { status: s.status });
  const { data: facture } = await s.admin
    .from("factures_emises")
    .select("*")
    .eq("id", params.id)
    .eq("family_id", s.familyId)
    .eq("statut", "emise")
    .maybeSingle();
  if (!facture) return NextResponse.json({ error: "Facture introuvable." }, { status: 404 });
  const pdf = await genererPdfFacture(facture, { signature: await chargerSignature(s.admin) });
  return new Response(pdf, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${facture.numero_complet}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
