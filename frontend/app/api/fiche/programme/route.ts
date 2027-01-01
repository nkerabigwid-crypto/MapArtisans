import { NextResponse, type NextRequest } from "next/server";
import { POINTS_COCHABLES } from "@/lib/programme";
import { refusSiArrete } from "@/lib/server/acces/abonnement";
import { getRepo } from "@/lib/server/repo";
import { sessionCookie, verifySession } from "@/lib/server/session";

export const runtime = "nodejs";

/** Coche ou décoche un point du programme que Google ne nous montre pas. */
export async function POST(request: NextRequest) {
  const session = await verifySession(request.cookies.get(sessionCookie.name)?.value);
  if (!session) return NextResponse.json({ error: "Connectez-vous d'abord." }, { status: 401 });

  const corps = (await request.json().catch(() => null)) as {
    profileId?: unknown;
    tache?: unknown;
    faite?: unknown;
  } | null;
  const { profileId, tache, faite } = corps ?? {};
  if (
    typeof profileId !== "string" ||
    typeof tache !== "string" ||
    typeof faite !== "boolean" ||
    !POINTS_COCHABLES.has(tache)
  ) {
    return NextResponse.json({ error: "Demande incomplète." }, { status: 400 });
  }

  const repo = getRepo();
  const fiche = await repo.findProfileForUser(session.uid, profileId);
  if (!fiche) return NextResponse.json({ error: "Fiche introuvable." }, { status: 404 });
  const arret = refusSiArrete(await repo.getCompanyForProfile(fiche.id));
  if (arret) return arret;

  await repo.cocherTache(fiche.id, tache, faite);
  return NextResponse.json({ ok: true });
}
