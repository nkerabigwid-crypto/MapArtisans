import { NextResponse, type NextRequest } from "next/server";
import { faqParDefaut } from "@/lib/faq";
import { assistantOuvert } from "@/lib/server/assistant/contexte";
import { getRepo } from "@/lib/server/repo";

export const runtime = "nodejs";

/**
 * Ce que la fenêtre doit savoir pour s'afficher : un nom, une couleur, trois
 * questions. Rien de tout cela n'est secret, d'où l'accès ouvert à tous.
 *
 * 404 quand l'assistant est éteint ou l'abonnement fini : la fenêtre ne
 * s'affiche alors PAS. Une bulle muette sur le site d'un client serait pire que
 * pas de bulle.
 */
export async function GET(request: NextRequest) {
  const entetes = { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=60" };
  const repo = getRepo();
  const ouvert = await assistantOuvert(repo, request.nextUrl.searchParams.get("cle") ?? "");
  if (!ouvert) {
    return NextResponse.json({ error: "Assistant indisponible." }, { status: 404, headers: entetes });
  }
  const { fiche, entreprise, reglages } = ouvert;
  const siennes = (await repo.listerFaqAssistant(fiche.id)).filter((f) => f.reponse);
  // Des questions ENTIÈRES ou rien : un bouton coupé au milieu ne se touche pas.
  const suggestions = [
    ...siennes.map((f) => f.question),
    ...faqParDefaut(entreprise.tradeType).map((f) => f.question),
  ]
    .filter((q, i, t) => q.length <= 60 && t.indexOf(q) === i)
    .slice(0, 3);
  return NextResponse.json(
    { nom: fiche.businessName, couleur: reglages.widgetColor, suggestions },
    { headers: entetes },
  );
}
