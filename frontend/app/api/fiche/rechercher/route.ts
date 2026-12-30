import { NextResponse, type NextRequest } from "next/server";
import { refusSiArrete } from "@/lib/server/acces/abonnement";
import { getRepo } from "@/lib/server/repo";
import { verifySession, sessionCookie } from "@/lib/server/session";
import { motCleSuggere, proposerFiche } from "@/lib/server/google/rattachement";
import { EtablissementIntrouvable } from "@/lib/server/tracking/resoudre";
import { permisAujourdhui } from "@/lib/server/quotaJour";

export const runtime = "nodejs";

/** Google facture chaque recherche. Dix suffisent à corriger une faute de frappe. */
const RECHERCHES_PAR_JOUR = 10;

/** Trouve la fiche d'un artisan par son nom et sa ville. N'enregistre rien. */
export async function POST(request: NextRequest) {
  const session = await verifySession(request.cookies.get(sessionCookie.name)?.value);
  if (!session) {
    return NextResponse.json({ error: "Connectez-vous d'abord." }, { status: 401 });
  }

  const corps = (await request.json().catch(() => null)) as {
    nom?: unknown;
    ville?: unknown;
  } | null;
  const nom = typeof corps?.nom === "string" ? corps.nom.trim().slice(0, 150) : "";
  const ville = typeof corps?.ville === "string" ? corps.ville.trim().slice(0, 100) : "";
  if (!nom || !ville) {
    return NextResponse.json({ error: "Indiquez le nom et la ville." }, { status: 400 });
  }

  const entreprise = await getRepo().findCompanyForUser(session.uid);
  if (!entreprise) {
    return NextResponse.json({ error: "Entreprise introuvable." }, { status: 404 });
  }
  const arret = refusSiArrete(entreprise);
  if (arret) return arret;

  try {
    if (!(await permisAujourdhui(`fiche:${session.uid}`, RECHERCHES_PAR_JOUR))) {
      return NextResponse.json(
        { error: "Trop de recherches aujourd'hui. Réessayez demain, ou écrivez-nous." },
        { status: 429 },
      );
    }
    const proposition = await proposerFiche(entreprise, { nom, ville });
    return NextResponse.json({
      ...proposition,
      motCle: motCleSuggere(entreprise.tradeType, ville),
    });
  } catch (erreur) {
    if (erreur instanceof EtablissementIntrouvable) {
      return NextResponse.json(
        {
          error:
            "Aucune fiche trouvée. Écrivez le nom exactement comme sur Google Maps, " +
            "avec la ville où se trouve votre entreprise.",
        },
        { status: 404 },
      );
    }
    console.error("[fiche] recherche échouée :", erreur);
    return NextResponse.json(
      { error: "La recherche n'a pas abouti. Réessayez dans un moment." },
      { status: 503 },
    );
  }
}
