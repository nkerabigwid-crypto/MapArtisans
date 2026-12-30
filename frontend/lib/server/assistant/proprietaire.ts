// PAS de `import "server-only"` : même raison que les autres modules de
// lib/server/ — voir la note détaillée dans ai/openai.ts.
import { NextResponse, type NextRequest } from "next/server";
import { assistantInclus } from "@/lib/data";
import { refusSiArrete } from "@/lib/server/acces/abonnement";
import { getRepo, type AssistantSettingsRecord, type Repo } from "@/lib/server/repo";
import { sessionCookie, verifySession } from "@/lib/server/session";

export interface AccesProprietaire {
  repo: Repo;
  userId: string;
  profileId: string;
  planId: string;
  reglages: AssistantSettingsRecord;
}

/**
 * Qui règle cet assistant, et en a-t-il le droit ?
 *
 * Le filtre de propriété est dans la requête SQL, jamais ici : c'est la seule
 * façon qu'aucune route ne puisse l'oublier.
 */
export async function accesProprietaire(
  request: NextRequest,
  profileId: unknown,
): Promise<AccesProprietaire | { erreur: NextResponse }> {
  const refus = (error: string, status: number) => ({
    erreur: NextResponse.json({ error }, { status }),
  });
  const session = await verifySession(request.cookies.get(sessionCookie.name)?.value);
  if (!session) return refus("Connectez-vous d'abord.", 401);
  if (typeof profileId !== "string" || !profileId) return refus("Fiche non précisée.", 400);

  const repo = getRepo();
  const reglages = await repo.findAssistantSettingsForUser(session.uid, profileId);
  // Même réponse qu'une fiche appartenant à un autre : ne pas distinguer
  // « inexistante » de « pas la vôtre » évite d'énumérer les fiches.
  if (!reglages) return refus("Fiche introuvable.", 404);

  const entreprise = await repo.getCompanyForProfile(profileId);
  const arret = refusSiArrete(entreprise);
  if (arret) return { erreur: arret };
  if (!entreprise || !assistantInclus(entreprise.planId)) {
    return refus("L'assistant est inclus à partir de la formule Essentiel.", 403);
  }
  return { repo, userId: session.uid, profileId, planId: entreprise.planId, reglages };
}
