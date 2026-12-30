import { NextResponse, type NextRequest } from "next/server";
import { getRepo } from "@/lib/server/repo";
import { verifySession, sessionCookie } from "@/lib/server/session";

export const runtime = "nodejs";

/** Allume ou éteint la demande d'avis automatique, pour toute la fiche. */
export async function PATCH(request: NextRequest) {
  const session = await verifySession(request.cookies.get(sessionCookie.name)?.value);
  if (!session) {
    return NextResponse.json({ error: "Connectez-vous d'abord." }, { status: 401 });
  }
  const corps = (await request.json().catch(() => null)) as {
    profileId?: unknown;
    actif?: unknown;
  } | null;
  if (typeof corps?.profileId !== "string" || typeof corps.actif !== "boolean") {
    return NextResponse.json({ error: "Champs manquants." }, { status: 400 });
  }
  const repo = getRepo();
  const fiche = await repo.findProfileForUser(session.uid, corps.profileId);
  if (!fiche) return NextResponse.json({ error: "Fiche introuvable." }, { status: 404 });
  await repo.majAvisAutomatique(fiche.id, corps.actif);
  return NextResponse.json({ ok: true, actif: corps.actif });
}
