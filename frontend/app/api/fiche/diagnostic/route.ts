import { NextResponse, type NextRequest } from "next/server";
import { refusSiArrete } from "@/lib/server/acces/abonnement";
import { permisAujourdhui } from "@/lib/server/quotaJour";
import { getRepo } from "@/lib/server/repo";
import { verifySession, sessionCookie } from "@/lib/server/session";
import { diagnostiquer } from "@/lib/server/tracking/diagnostic";

export const runtime = "nodejs";

/** Un diagnostic coûte 5 à 8 centimes de dollar, une fois les appels gratuits du mois épuisés. */
const PAR_JOUR = 20;

const SANS_CACHE = { headers: { "Cache-Control": "private, no-store" } };

/**
 * Le diagnostic de la fiche, demandé par l'écran une fois affiché : la page ne
 * doit ni attendre Google, ni tomber avec lui.
 */
export async function GET(request: NextRequest) {
  const session = await verifySession(request.cookies.get(sessionCookie.name)?.value);
  if (!session) return NextResponse.json({ error: "Connectez-vous d'abord." }, { status: 401 });

  const repo = getRepo();
  const id = request.nextUrl.searchParams.get("profileId") ?? "";
  const fiche = id ? await repo.findProfileForUser(session.uid, id) : null;
  const entreprise = fiche && (await repo.getCompanyForProfile(fiche.id));
  if (!fiche?.placeId || !entreprise) {
    return NextResponse.json({ error: "Fiche introuvable." }, { status: 404 });
  }
  const arret = refusSiArrete(entreprise);
  if (arret) return arret;

  if (!(await permisAujourdhui(`diagnostic:${fiche.id}`, PAR_JOUR))) {
    return NextResponse.json(
      { error: "Votre fiche a déjà été diagnostiquée plusieurs fois aujourd'hui. Revenez demain." },
      { status: 429 },
    );
  }

  try {
    const diagnostic = await diagnostiquer(repo, { ...fiche, placeId: fiche.placeId }, entreprise);
    return NextResponse.json(diagnostic, SANS_CACHE);
  } catch (erreur) {
    console.error(`[diagnostic] fiche ${fiche.id} en échec :`, erreur);
    return NextResponse.json(
      { error: "Google n'a pas répondu. Réessayez dans un instant." },
      { status: 502 },
    );
  }
}
