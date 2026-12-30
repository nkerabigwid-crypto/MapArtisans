import { NextResponse, type NextRequest } from "next/server";
import { lireJetonAvis } from "@/lib/server/avis/jeton";
import { enregistrerDecision } from "@/lib/server/avis/reponse";
import { getRepo } from "@/lib/server/repo";

export const runtime = "nodejs";

/**
 * Le OK du client, depuis le lien de son e-mail et sans connexion.
 *
 * En POST seulement : les messageries ouvrent les liens toutes seules pour les
 * vérifier, et une ouverture ne doit jamais valoir accord.
 */
export async function POST(request: NextRequest) {
  const corps = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const id = lireJetonAvis(corps?.jeton);
  const repo = getRepo();
  const avis = id ? await repo.getReviewById(id) : null;
  if (!avis || typeof corps?.accord !== "boolean") {
    return NextResponse.json({ error: "Ce lien n'est plus valable." }, { status: 404 });
  }
  const r = await enregistrerDecision(repo, avis, { accord: corps.accord, texte: corps.texte });
  return r.ok
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: r.raison }, { status: 409 });
}
