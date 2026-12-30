import { NextResponse, type NextRequest } from "next/server";
import { demanderAccord, lireAvisSaisi, preparerReponse } from "@/lib/server/avis/reponse";
import { getRepo, type Repo } from "@/lib/server/repo";
import { sessionCookie, verifySession } from "@/lib/server/session";

export const runtime = "nodejs";

const refus = (error: string, status: number) => NextResponse.json({ error }, { status });

/** 404 et non 403, comme la console : pour les autres, cette route n'existe pas. */
async function admin(request: NextRequest): Promise<Repo | null> {
  const session = await verifySession(request.cookies.get(sessionCookie.name)?.value);
  if (!session) return null;
  const repo = getRepo();
  return (await repo.findUserById(session.uid))?.role === "admin" ? repo : null;
}

/** Nous avons lu un avis sur Google : écrire la réponse et demander son OK au client. */
export async function POST(request: NextRequest) {
  const repo = await admin(request);
  if (!repo) return refus("Introuvable.", 404);
  const corps = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const saisi = lireAvisSaisi(corps);
  if (typeof corps?.ficheId !== "string" || !saisi) {
    return refus("Choisissez l'entreprise et le nombre d'étoiles.", 400);
  }
  try {
    const r = await preparerReponse(repo, corps.ficheId, saisi);
    if (!r.ok) {
      return refus(r.raison === "deja-saisi" ? "Cet avis est déjà saisi." : "Fiche introuvable.", 409);
    }
    try {
      await demanderAccord(repo, r.avis);
      return NextResponse.json({ envoye: true });
    } catch (erreur) {
      // L'avis et sa réponse sont enregistrés : seul l'e-mail est à refaire. On
      // le marque comme demandé, sinon il ne figurerait dans aucune liste.
      console.error("[avis] demande d'accord non envoyée :", erreur);
      await repo.noterDemandeAccord(r.avis.id);
      return NextResponse.json({ envoye: false });
    }
  } catch (erreur) {
    console.error("[avis] réponse non écrite :", erreur);
    return refus("L'IA n'a pas répondu. Réessayez dans un instant.", 502);
  }
}

/** « C'est en ligne », relance du client, ou gestion confiée / reprise. */
export async function PATCH(request: NextRequest) {
  const repo = await admin(request);
  if (!repo) return refus("Introuvable.", 404);
  const corps = (await request.json().catch(() => null)) as Record<string, unknown> | null;

  if (typeof corps?.ficheId === "string" && typeof corps.gestionnaire === "boolean") {
    await repo.majGestionnaire(corps.ficheId, corps.gestionnaire);
    return NextResponse.json({ ok: true });
  }

  const avis = typeof corps?.avisId === "string" ? await repo.getReviewById(corps.avisId) : null;
  if (!avis) return refus("Avis introuvable.", 404);
  if (corps?.action === "relancer") {
    if (avis.accordLe) return refus("Le client a déjà dit OK.", 409);
    try {
      await demanderAccord(repo, avis);
      return NextResponse.json({ ok: true });
    } catch (erreur) {
      console.error("[avis] relance non envoyée :", erreur);
      return refus("L'e-mail n'est pas parti.", 502);
    }
  }
  if (corps?.action === "publiee") {
    // Le OK du client d'abord, toujours : c'est toute la promesse.
    if (!avis.accordLe || !avis.aiReplyDraft) {
      return refus("Le client n'a pas encore dit OK.", 409);
    }
    await repo.saveReviewReply(avis.id, avis.aiReplyDraft);
    return NextResponse.json({ ok: true });
  }
  return refus("Action inconnue.", 400);
}
