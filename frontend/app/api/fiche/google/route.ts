import { NextResponse, type NextRequest } from "next/server";
import { refusSiArrete } from "@/lib/server/acces/abonnement";
import { ouvrirAcces, rendreAcces } from "@/lib/server/google/acces";
import { lireStatistiques } from "@/lib/server/google/statistiques";
import { getRepo } from "@/lib/server/repo";
import { sessionCookie, verifySession } from "@/lib/server/session";

export const runtime = "nodejs";

const refus = (error: string, status: number) => NextResponse.json({ error }, { status });

async function saFiche(request: NextRequest) {
  const session = await verifySession(request.cookies.get(sessionCookie.name)?.value);
  const id = request.nextUrl.searchParams.get("ficheId");
  const repo = getRepo();
  return { repo, fiche: session && id ? await repo.findProfileForUser(session.uid, id) : null };
}

/** Appels, itinéraires, clics et vues, comptés par Google. Jamais enregistrés. */
export async function GET(request: NextRequest) {
  const { repo, fiche } = await saFiche(request);
  if (!fiche) return refus("Fiche introuvable.", 404);
  const arret = refusSiArrete(await repo.getCompanyForProfile(fiche.id));
  if (arret) return arret;
  try {
    const acces = await ouvrirAcces(repo, fiche.id);
    if (!acces) return refus("Votre compte Google n'est pas connecté.", 409);
    return NextResponse.json(
      { statistiques: await lireStatistiques(acces) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (erreur) {
    console.error("[google] statistiques non lues :", erreur);
    return refus("Google n'a pas donné vos chiffres. Réessayez plus tard.", 502);
  }
}

/** Il déconnecte son compte. Possible même impayé : c'est son droit. */
export async function DELETE(request: NextRequest) {
  const { repo, fiche } = await saFiche(request);
  if (!fiche) return refus("Fiche introuvable.", 404);
  await rendreAcces(repo, fiche.id);
  return NextResponse.json({ ok: true });
}
