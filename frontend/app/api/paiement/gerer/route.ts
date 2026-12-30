import { NextResponse, type NextRequest } from "next/server";
import { ouvrirEspaceClient, pagePourRegler } from "@/lib/server/paiement/stripe";
import { getRepo } from "@/lib/server/repo";
import { sessionCookie, verifySession } from "@/lib/server/session";
import { SITE_URL } from "@/lib/site";

export const runtime = "nodejs";

/**
 * Carte, paiements, résiliation : tout se passe chez Stripe. Le client vient du cookie signé.
 *
 * `payer` ouvre la facture refusée. L'espace client reste l'issue si elle est introuvable.
 */
export async function POST(request: NextRequest) {
  const session = await verifySession(request.cookies.get(sessionCookie.name)?.value);
  if (!session) return NextResponse.json({ error: "Connectez-vous d'abord." }, { status: 401 });
  const entreprise = await getRepo().findCompanyForUser(session.uid);
  if (!entreprise?.stripeCustomerId) {
    return NextResponse.json({ error: "Vous n'avez pas encore d'abonnement." }, { status: 409 });
  }
  const corps = (await request.json().catch(() => null)) as { payer?: unknown } | null;
  try {
    const facture =
      corps?.payer === true && entreprise.stripeSubscriptionId
        ? await pagePourRegler(entreprise.stripeSubscriptionId).catch((erreur) => {
            console.error("[paiement] facture à régler introuvable :", erreur);
            return null;
          })
        : null;
    return NextResponse.json({
      url: facture ?? (await ouvrirEspaceClient(entreprise.stripeCustomerId, SITE_URL)),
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
