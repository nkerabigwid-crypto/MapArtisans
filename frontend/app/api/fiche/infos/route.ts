import { NextResponse, type NextRequest } from "next/server";
import { refusSiArrete } from "@/lib/server/acces/abonnement";
import { lireJetonFiche } from "@/lib/server/avis/jeton";
import { enregistrerInfos, lireInfosFiche } from "@/lib/server/fiche/preparation";
import { getRepo } from "@/lib/server/repo";

export const runtime = "nodejs";

/** Les réponses du client pour sa fiche, depuis le lien de son e-mail et sans connexion. */
export async function POST(request: NextRequest) {
  const corps = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const id = lireJetonFiche(corps?.jeton);
  if (!id) return NextResponse.json({ error: "Ce lien n'est plus valable." }, { status: 404 });
  const infos = lireInfosFiche(corps);
  if (typeof infos === "string") return NextResponse.json({ error: infos }, { status: 400 });
  const repo = getRepo();
  const preparation = await repo.getPreparationFiche(id);
  const arret = preparation && refusSiArrete(preparation);
  if (arret) return arret;
  return (await enregistrerInfos(repo, id, infos))
    ? NextResponse.json({ ok: true })
    : NextResponse.json(
        { error: "Votre fiche est déjà en ligne. Répondez à notre e-mail pour la changer." },
        { status: 409 },
      );
}
