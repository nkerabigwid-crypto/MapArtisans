import { NextResponse, type NextRequest } from "next/server";
import { FAQ_MAX_ENTREES } from "@/lib/server/assistant/contexte";
import { accesProprietaire } from "@/lib/server/assistant/proprietaire";

export const runtime = "nodejs";

/** Questions-réponses de l'assistant : ce que l'entreprise lui apprend. */

const texte = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";

export async function POST(request: NextRequest) {
  const corps = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const a = await accesProprietaire(request, corps?.ficheId);
  if ("erreur" in a) return a.erreur;

  const question = texte(corps?.question, 200);
  const reponse = texte(corps?.reponse, 1000);
  if (question.length < 3 || reponse.length < 2) {
    return NextResponse.json({ error: "Écrivez la question et la réponse." }, { status: 400 });
  }
  const id = typeof corps?.id === "string" ? corps.id : null;
  const faq = await a.repo.listerFaqAssistant(a.profileId);
  if (id && !faq.some((f) => f.id === id)) {
    return NextResponse.json({ error: "Question introuvable." }, { status: 404 });
  }
  // Reformuler une question vers une autre qui existe déjà : on le dit, plutôt
  // que d'échouer sur la contrainte de la base.
  if (faq.some((f) => f.id !== id && f.reponse && f.question.toLowerCase() === question.toLowerCase())) {
    return NextResponse.json({ error: "Cette question a déjà une réponse." }, { status: 409 });
  }
  if (faq.filter((f) => f.reponse && f.id !== id).length >= FAQ_MAX_ENTREES) {
    return NextResponse.json(
      { error: `Votre assistant retient ${FAQ_MAX_ENTREES} réponses. Retirez-en une d'abord.` },
      { status: 403 },
    );
  }
  await a.repo.enregistrerFaqAssistant({ profileId: a.profileId, id, question, reponse });
  return NextResponse.json({ faq: await a.repo.listerFaqAssistant(a.profileId) });
}

export async function DELETE(request: NextRequest) {
  const corps = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const a = await accesProprietaire(request, corps?.ficheId);
  if ("erreur" in a) return a.erreur;
  const faq = await a.repo.listerFaqAssistant(a.profileId);
  const cible = faq.find((f) => f.id === corps?.id);
  if (!cible) return NextResponse.json({ error: "Question introuvable." }, { status: 404 });
  await a.repo.supprimerFaqAssistant(a.profileId, cible.id);
  return NextResponse.json({ faq: faq.filter((f) => f !== cible) });
}
