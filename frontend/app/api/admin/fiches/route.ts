import { NextResponse, type NextRequest } from "next/server";
import { repoAdmin } from "@/lib/server/acces/admin";
import { relancerInfos, terminerPreparation } from "@/lib/server/fiche/preparation";

export const runtime = "nodejs";

/** Relancer un client, ou lui annoncer que sa fiche est en ligne. */
export async function PATCH(request: NextRequest) {
  const repo = await repoAdmin(request);
  if (!repo) return NextResponse.json({ error: "Introuvable." }, { status: 404 });
  const corps = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const p =
    typeof corps?.companyId === "string" && /^[0-9a-f-]{36}$/.test(corps.companyId)
      ? await repo.getPreparationFiche(corps.companyId)
      : null;
  if (!p) return NextResponse.json({ error: "Fiche introuvable." }, { status: 404 });
  if (corps?.action === "prete") return NextResponse.json({ envoye: await terminerPreparation(repo, p) });
  if (corps?.action === "relancer") return NextResponse.json({ envoye: await relancerInfos(repo, p) });
  return NextResponse.json({ error: "Action inconnue." }, { status: 400 });
}
