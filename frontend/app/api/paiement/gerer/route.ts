import { NextResponse, type NextRequest } from "next/server";
import { ouvrirEspaceClient } from "@/lib/server/paiement/stripe";
import { getRepo } from "@/lib/server/repo";
import { sessionCookie, verifySession } from "@/lib/server/session";
import { SITE_URL } from "@/lib/site";

export const runtime = "nodejs";

/** Carte, paiements, résiliation : tout se passe chez Stripe. Le client vient du cookie signé. */
export async function POST(request: NextRequest) {
  const session = await verifySession(request.cookies.get(sessionCookie.name)?.value);
  if (!session) return NextResponse.json({ error: "Connectez-vous d'abord." }, { status: 401 });
  const entreprise = await getRepo().findCompanyForUser(session.uid);
  if (!entreprise?.stripeCustomerId) {
    return NextResponse.json({ error: "Vous n'avez pas encore d'abonnement." }, { status: 409 });
  }
  try {
    return NextResponse.json({
      url: await ouvrirEspaceClient(entreprise.stripeCustomerId, SITE_URL),
    });
  } catch (erreur) {
    console.error("[paiement] espace client indisponible :", erreur);
    // Le client garde une issue : une résiliation ne doit jamais rester bloquée.
    return NextResponse.json(
      { error: "Page indisponible. Écrivez à contact@mapartisans.com, nous le faisons pour vous." },
      { status: 503 },
    );
  }
}
