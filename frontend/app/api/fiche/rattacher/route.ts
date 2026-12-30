import { NextResponse, type NextRequest } from "next/server";
import { refusSiArrete } from "@/lib/server/acces/abonnement";
import { getRepo } from "@/lib/server/repo";
import { verifySession, sessionCookie } from "@/lib/server/session";
import { rattacherFiche, RattachementRefuse } from "@/lib/server/google/rattachement";

export const runtime = "nodejs";

/** Rattache la fiche que l'artisan vient de reconnaître. */
export async function POST(request: NextRequest) {
  const session = await verifySession(request.cookies.get(sessionCookie.name)?.value);
  if (!session) {
    return NextResponse.json({ error: "Connectez-vous d'abord." }, { status: 401 });
  }

  const corps = (await request.json().catch(() => null)) as {
    jeton?: unknown;
    motCle?: unknown;
  } | null;
  if (typeof corps?.jeton !== "string") {
    return NextResponse.json({ error: "Champs manquants." }, { status: 400 });
  }
  const motCle =
    typeof corps.motCle === "string" ? corps.motCle.trim().toLowerCase().slice(0, 80) : "";

  const repo = getRepo();
  const entreprise = await repo.findCompanyForUser(session.uid);
  if (!entreprise) {
    return NextResponse.json({ error: "Entreprise introuvable." }, { status: 404 });
  }
  const arret = refusSiArrete(entreprise);
  if (arret) return arret;

  try {
    const fiche = await rattacherFiche(repo, entreprise, corps.jeton, motCle);
    return NextResponse.json({ ok: true, ficheId: fiche.id });
  } catch (erreur) {
    if (erreur instanceof RattachementRefuse) {
      return NextResponse.json({ error: erreur.message }, { status: 409 });
    }
    console.error("[fiche] rattachement échoué :", erreur);
    return NextResponse.json(
      { error: "Le rattachement n'a pas abouti. Réessayez dans un moment." },
      { status: 503 },
    );
  }
}
