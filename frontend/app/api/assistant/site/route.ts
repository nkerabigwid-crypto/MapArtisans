import { NextResponse, type NextRequest } from "next/server";
import { lireSite, normaliserAdresseSite } from "@/lib/server/assistant/lireSite";
import { accesProprietaire } from "@/lib/server/assistant/proprietaire";
import { permisAujourdhui } from "@/lib/server/quotaJour";

export const runtime = "nodejs";

const LECTURES_PAR_JOUR = 10;

/** En dessous, la page n'a presque rien montré : site construit en JavaScript. */
const TEXTE_UTILE_MIN = 200;

/**
 * Lit le site de l'entreprise et le confie à la mémoire de l'assistant.
 *
 * Le même geste AUTORISE ce site à afficher la fenêtre : demander l'adresse deux
 * fois, une pour lire et une pour autoriser, serait une question de trop.
 */
export async function POST(request: NextRequest) {
  const corps = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const a = await accesProprietaire(request, corps?.ficheId);
  if ("erreur" in a) return a.erreur;

  const adresse = typeof corps?.url === "string" ? corps.url : "";
  const cible = normaliserAdresseSite(adresse);
  if (!cible) {
    return NextResponse.json(
      { error: "Adresse illisible. Exemple : www.mon-entreprise.ch" },
      { status: 400 },
    );
  }
  if (!(await permisAujourdhui(`lecture-site:${a.userId}`, LECTURES_PAR_JOUR))) {
    return NextResponse.json(
      { error: "Votre site a déjà été relu plusieurs fois aujourd'hui. Réessayez demain." },
      { status: 429 },
    );
  }

  const lu = await lireSite(adresse);
  if (!lu) {
    return NextResponse.json(
      { error: "Ce site ne répond pas à notre lecteur. Vérifiez l'adresse, ou écrivez vos réponses vous-même." },
      { status: 422 },
    );
  }
  await a.repo.majSiteAssistant({
    profileId: a.profileId,
    url: lu.url,
    texte: lu.texte,
    pages: lu.pages,
  });
  const hotes = new Set([
    ...a.reglages.allowedOrigins,
    ...[cible.hostname, lu.hote].map((h) => h.replace(/^www\./, "")),
  ]);
  await a.repo.majReglagesAssistant({
    profileId: a.profileId,
    allowedOrigins: [...hotes].slice(-10),
  });
  return NextResponse.json({
    pages: lu.pages,
    caracteres: lu.texte.length,
    peuDeTexte: lu.texte.length < TEXTE_UTILE_MIN,
  });
}
