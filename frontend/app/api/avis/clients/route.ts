import { NextResponse, type NextRequest } from "next/server";
import { getRepo } from "@/lib/server/repo";
import { verifySession, sessionCookie } from "@/lib/server/session";
import { lireClients } from "@/lib/server/sms/numero";
import { CLIENTS_MAX, programmerApresService } from "@/lib/server/sms/avisAutomatique";

export const runtime = "nodejs";

/**
 * Les clients servis aujourd'hui : un par ligne, la demande part toute seule.
 *
 * Aucune case « satisfait ? », et il ne faut pas en ajouter : tous les clients
 * saisis reçoivent la demande.
 */
export async function POST(request: NextRequest) {
  const session = await verifySession(request.cookies.get(sessionCookie.name)?.value);
  if (!session) {
    return NextResponse.json({ error: "Connectez-vous d'abord." }, { status: 401 });
  }
  const corps = (await request.json().catch(() => null)) as {
    profileId?: unknown;
    texte?: unknown;
  } | null;
  if (typeof corps?.profileId !== "string" || typeof corps.texte !== "string") {
    return NextResponse.json({ error: "Champs manquants." }, { status: 400 });
  }

  const repo = getRepo();
  const fiche = await repo.findProfileForUser(session.uid, corps.profileId);
  if (!fiche) return NextResponse.json({ error: "Fiche introuvable." }, { status: 404 });
  const entreprise = await repo.getCompanyForProfile(fiche.id);

  const lignes = lireClients(corps.texte.slice(0, 8000), entreprise?.country);
  if (lignes.length === 0) {
    return NextResponse.json({ error: "Écrivez au moins un client." }, { status: 400 });
  }
  if (lignes.length > CLIENTS_MAX) {
    return NextResponse.json(
      {
        error:
          `${CLIENTS_MAX} clients au maximum à la fois. Cet envoi est fait pour ceux ` +
          "que vous venez de servir, pas pour un ancien fichier.",
      },
      { status: 400 },
    );
  }

  const prevus: { nom: string | null; numero: string; prevueLe: string }[] = [];
  const refuses: { ligne: string; message: string }[] = [];
  // L'un après l'autre : deux lignes au même numéro doivent se voir.
  for (const c of lignes) {
    if (!c.numero) {
      refuses.push({ ligne: c.ligne, message: "Numéro illisible." });
      continue;
    }
    const r = await programmerApresService(repo, fiche, { numero: c.numero, nom: c.nom });
    if (r.ok) prevus.push({ nom: c.nom, numero: c.numero, prevueLe: r.prevueLe.toISOString() });
    else refuses.push({ ligne: c.ligne, message: r.message });
  }
  return NextResponse.json({ prevus, refuses });
}
