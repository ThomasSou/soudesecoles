import { NextResponse } from "next/server";
import { familleConnectee } from "../../../lib/familleConnectee";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

// Factures émises par le Sou à la famille connectée (les annulées sont masquées).
export async function GET(request) {
  const s = await familleConnectee(request);
  if (s.error) return NextResponse.json({ error: s.error }, { status: s.status });
  const { data, error } = await s.admin
    .from("factures_emises")
    .select("id, numero_complet, type_piece, date_facture, objet, montant_cents")
    .eq("family_id", s.familyId)
    .eq("statut", "emise")
    .order("date_facture", { ascending: false });
  // Colonne absente tant que la migration 0066 n'est pas passée : aucune facture.
  if (error) return NextResponse.json({ ok: true, factures: [] });
  return NextResponse.json({ ok: true, factures: data || [] });
}
