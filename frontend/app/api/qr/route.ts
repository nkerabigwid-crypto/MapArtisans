import { NextResponse, type NextRequest } from "next/server";
import { refusSiArrete } from "@/lib/server/acces/abonnement";
import { generateReviewQr } from "@/lib/server/qr";
import { getRepo } from "@/lib/server/repo";
import { verifySession, sessionCookie } from "@/lib/server/session";

export const runtime = "nodejs";

/**
 * Sert le QR code de collecte d'avis, au format SVG.
 *
 * POURQUOI UNE ROUTE PLUTÔT QU'UNE GÉNÉRATION DANS LA PAGE
 *
 * Le tableau de bord est un composant client ; la bibliothèque de génération
 * est serveur. Une route évite d'embarquer l'encodeur QR dans le paquet envoyé
 * au navigateur, et donne en prime une URL stable — donc téléchargeable et
 * imprimable directement, sans passer par un blob JavaScript.
 *
 * POURQUOI LE place_id N'EST PAS UN PARAMÈTRE
 *
 * Accepter un identifiant arbitraire ferait de cette route un générateur de QR
 * codes ouvert, utilisable par n'importe qui pour fabriquer des liens d'avis
 * vers n'importe quelle fiche. La fiche vient donc du serveur.
 *
 * La fiche est celle de la SESSION. Elle venait auparavant des données de
 * démonstration — le siège de Google à Sydney — pour tout le monde : un artisan
 * aurait imprimé sur sa camionnette un code menant à la fiche d'un autre.
 */
export async function GET(request: NextRequest) {
  const session = await verifySession(request.cookies.get(sessionCookie.name)?.value);
  if (!session) return new NextResponse("Connectez-vous d'abord.", { status: 401 });

  const repo = getRepo();
  const arret = refusSiArrete(await repo.findCompanyForUser(session.uid));
  if (arret) return arret;
  const [fiche] = await repo.listProfilesForUser(session.uid);
  const placeId = fiche?.placeId;
  if (!placeId) {
    return new NextResponse("Fiche Google pas encore rattachee.", { status: 409 });
  }

  const svg = await generateReviewQr(placeId);
  const telecharger = request.nextUrl.searchParams.get("telecharger") === "1";

  return new NextResponse(svg, {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      // Jamais en cache : la même adresse sert un code différent à chaque
      // compte, et deux comptes peuvent partager un navigateur.
      "cache-control": "private, no-store",
      ...(telecharger
        ? { "content-disposition": `attachment; filename="qr-code-avis.svg"` }
        : {}),
    },
  });
}
