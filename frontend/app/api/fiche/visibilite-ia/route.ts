import { NextResponse, type NextRequest } from "next/server";
import { refusSiArrete } from "@/lib/server/acces/abonnement";
import { permisAujourdhui } from "@/lib/server/quotaJour";
import { getRepo } from "@/lib/server/repo";
import { sessionCookie, verifySession } from "@/lib/server/session";
import { mesurerUneFois } from "@/lib/server/tracking/suiviVisibiliteIa";

export const runtime = "nodejs";

/** Une mesure coûte 0.11 USD. Deux par fiche : la seconde sert après une panne. */
const ESSAIS_PAR_FICHE = 2;
const PAR_JOUR_EN_TOUT = 30;

/**
 * Première mesure « Visibilité IA », offerte à qui n'a pas la formule : il voit
 * son propre résultat avant de décider. La suite, chaque semaine, est payante.
 */
export async function POST(request: NextRequest) {
  const session = await verifySession(request.cookies.get(sessionCookie.name)?.value);
  if (!session) return NextResponse.json({ error: "Connectez-vous d'abord." }, { status: 401 });

  const corps = (await request.json().catch(() => null)) as { profileId?: unknown } | null;
  const repo = getRepo();
  const fiche =
    typeof corps?.profileId === "string" ? await repo.findProfileForUser(session.uid, corps.profileId) : null;
  const entreprise = fiche && (await repo.getCompanyForProfile(fiche.id));
  if (!fiche || !entreprise) return NextResponse.json({ error: "Fiche introuvable." }, { status: 404 });
  const arret = refusSiArrete(entreprise);
  if (arret) return arret;

  try {
    const resultat = await mesurerUneFois(
      repo,
      fiche,
      entreprise,
      async () =>
        (await permisAujourdhui(`ia-fiche:${fiche.id}`, ESSAIS_PAR_FICHE)) &&
        (await permisAujourdhui("ia-premiere-mesure", PAR_JOUR_EN_TOUT)),
    );
    if (resultat === "plafond") {
      return NextResponse.json(
        { error: "Trop de questions posées à l'IA aujourd'hui. Réessayez demain." },
        { status: 429 },
      );
    }
    if (resultat === "impossible") {
      return NextResponse.json({ error: "Cette mesure n'est pas possible pour votre fiche." }, { status: 409 });
    }
    return NextResponse.json({ ok: true });
  } catch (erreur) {
    console.error(`[visibilité IA] fiche ${fiche.id} en échec :`, erreur);
    return NextResponse.json({ error: "L'IA n'a pas répondu. Réessayez dans un instant." }, { status: 502 });
  }
}
