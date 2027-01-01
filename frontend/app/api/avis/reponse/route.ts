import { NextResponse, type NextRequest } from "next/server";
import {
  enregistrerDecision,
  lireAvisSaisi,
  preparerReponse,
  type AvisSaisi,
} from "@/lib/server/avis/reponse";
import { refusSiArrete } from "@/lib/server/acces/abonnement";
import { permisAujourdhui } from "@/lib/server/quotaJour";
import {
  getRepo,
  type GoogleProfileRecord,
  type Repo,
  type ReviewRecord,
} from "@/lib/server/repo";
import { sessionCookie, verifySession } from "@/lib/server/session";

export const runtime = "nodejs";

const REPONSES_PAR_JOUR = 20;

const refus = (error: string, status: number) => NextResponse.json({ error }, { status });

async function acces(
  request: NextRequest,
  ficheId: unknown,
): Promise<{ repo: Repo; fiche: GoogleProfileRecord } | { erreur: NextResponse }> {
  const session = await verifySession(request.cookies.get(sessionCookie.name)?.value);
  if (!session) return { erreur: refus("Connectez-vous d'abord.", 401) };
  const repo = getRepo();
  const fiche =
    typeof ficheId === "string" ? await repo.findProfileForUser(session.uid, ficheId) : null;
  if (!fiche) return { erreur: refus("Fiche introuvable.", 404) };
  const entreprise = await repo.getCompanyForProfile(fiche.id);
  const arret = refusSiArrete(entreprise);
  if (arret) return { erreur: arret };
  return { repo, fiche };
}

/** Un avis collé, ou un ancien avis lu chez Google : l'assistant écrit la réponse. */
export async function POST(request: NextRequest) {
  const corps = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const a = await acces(request, corps?.ficheId);
  if ("erreur" in a) return a.erreur;
  let saisi: AvisSaisi | null = null;
  let existant: ReviewRecord | undefined;
  if (typeof corps?.avisId === "string") {
    const avis = await a.repo.getReviewById(corps.avisId);
    if (!avis || avis.googleProfileId !== a.fiche.id) return refus("Avis introuvable.", 404);
    if (avis.status === "approved" || avis.accordLe) return refus("Une réponse est déjà prête.", 409);
    existant = avis;
    saisi = { auteur: avis.reviewerName, note: avis.rating, texte: avis.comment };
  } else {
    saisi = lireAvisSaisi(corps);
  }
  if (!saisi) return refus("Choisissez le nombre d'étoiles.", 400);
  if (!(await permisAujourdhui(`reponse-avis:${a.fiche.id}`, REPONSES_PAR_JOUR))) {
    return refus("Vingt réponses ont déjà été écrites aujourd'hui. Réessayez demain.", 429);
  }
  try {
    const r = await preparerReponse(a.repo, a.fiche.id, saisi, {}, existant);
    if (r.ok) return NextResponse.json({ id: r.avis.id, reponse: r.avis.aiReplyDraft });
    return r.raison === "deja-saisi"
      ? refus("Cet avis est déjà dans votre liste.", 409)
      : refus("Fiche introuvable.", 404);
  } catch (erreur) {
    console.error("[avis] réponse non écrite :", erreur);
    return refus("La réponse n'a pas pu être écrite. Réessayez dans un instant.", 502);
  }
}

/** Sa décision : OK pour que nous publiions, refus, ou « je l'ai publiée moi-même ». */
export async function PATCH(request: NextRequest) {
  const corps = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const a = await acces(request, corps?.ficheId);
  if ("erreur" in a) return a.erreur;
  const avis = typeof corps?.avisId === "string" ? await a.repo.getReviewById(corps.avisId) : null;
  if (!avis || avis.googleProfileId !== a.fiche.id) return refus("Avis introuvable.", 404);

  const { action, texte } = corps as { action?: unknown; texte?: unknown };
  const geree = Boolean(a.fiche.gestionnaireDepuis || a.fiche.googleConnecteLe);
  if (action === "publiee") {
    // Confiée à nous, la réponse n'est « en ligne » que lorsque NOUS l'y avons mise.
    if (geree) return refus("Dites OK, nous la publions pour vous.", 409);
    const final = typeof texte === "string" ? texte.trim().slice(0, 4000) : "";
    if (final.length < 2) return refus("La réponse est vide.", 400);
    await a.repo.saveReviewReply(avis.id, final);
    return NextResponse.json({ ok: true });
  }
  if (action !== "accord" && action !== "refus") return refus("Action inconnue.", 400);
  if (action === "accord" && !geree) {
    return refus("Connectez d'abord votre compte Google, ou ajoutez-nous comme gestionnaire.", 409);
  }
  const r = await enregistrerDecision(a.repo, avis, { accord: action === "accord", texte });
  return r.ok ? NextResponse.json({ ok: true, envoyee: r.envoyee }) : refus(r.raison, 409);
}
