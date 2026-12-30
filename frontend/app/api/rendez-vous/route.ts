import { NextResponse, type NextRequest } from "next/server";
import { refusSiArrete } from "@/lib/server/acces/abonnement";
import {
  getRepo,
  type GoogleProfileRecord,
  type RendezVousRecord,
  type Repo,
} from "@/lib/server/repo";
import { ANCIENNETE_MAX_JOURS, programmerApresService } from "@/lib/server/sms/avisAutomatique";
import { normaliserNumero } from "@/lib/server/sms/numero";
import { verifySession, sessionCookie } from "@/lib/server/session";

export const runtime = "nodejs";

/**
 * Statut d'un rendez-vous : honoré ou annulé.
 *
 * Le filtre de propriété vit dans la requête SQL du dépôt, pas ici : c'est la
 * seule façon qu'aucune route ne puisse l'oublier. Un identifiant deviné ne
 * doit pas laisser modifier l'agenda d'un autre artisan.
 */
export async function PATCH(request: NextRequest) {
  const session = await verifySession(request.cookies.get(sessionCookie.name)?.value);
  if (!session) {
    return NextResponse.json({ error: "Connectez-vous d'abord." }, { status: 401 });
  }

  let corps: { ficheId?: unknown; rendezVousId?: unknown; statut?: unknown };
  try {
    corps = (await request.json()) as typeof corps;
  } catch {
    return NextResponse.json({ error: "Requête illisible." }, { status: 400 });
  }

  const { ficheId, rendezVousId, statut } = corps;
  if (typeof ficheId !== "string" || typeof rendezVousId !== "string") {
    return NextResponse.json({ error: "Champs manquants." }, { status: 400 });
  }
  if (statut !== "honored" && statut !== "canceled") {
    // `honored` et non `done` : vocabulaire imposé par la contrainte de la
    // migration 016. Refuser tôt évite une erreur SQL illisible.
    return NextResponse.json({ error: "Statut inconnu." }, { status: 400 });
  }

  const repo = getRepo();
  const fiche = await repo.findProfileForUser(session.uid, ficheId);
  if (!fiche) {
    return NextResponse.json({ error: "Fiche introuvable." }, { status: 404 });
  }

  try {
    const rdv = (await repo.listerRendezVous(fiche.id, 500)).find((r) => r.id === rendezVousId);
    await repo.majStatutRendezVous({ rendezVousId, profileId: fiche.id, statut });
    const avis =
      statut === "honored" && rdv && fiche.avisAutomatique
        ? await programmerAvis(repo, fiche, rdv)
        : null;
    return NextResponse.json({ ok: true, statut, avis });
  } catch {
    return NextResponse.json({ error: "Rendez-vous introuvable." }, { status: 404 });
  }
}

/**
 * Programme la demande d'avis du client qui vient d'être servi.
 *
 * Ne fait JAMAIS échouer le clic : le rendez-vous est honoré, c'est ce que
 * l'artisan a demandé. Si la demande ne peut pas partir, il lit pourquoi.
 */
async function programmerAvis(
  repo: Repo,
  fiche: GoogleProfileRecord,
  rdv: RendezVousRecord,
): Promise<{ prevueLe: string } | { message: string } | null> {
  // Un vieux rendez-vous coché en rangeant l'agenda n'est plus un client « qui
  // vient d'être servi » : lui écrire des mois après surprendrait.
  const age = Date.now() - rdv.requestedAt.getTime();
  if (age > ANCIENNETE_MAX_JOURS * 24 * 3600 * 1000) return null;
  try {
    const entreprise = await repo.getCompanyForProfile(fiche.id);
    const numero = normaliserNumero(rdv.clientPhone, entreprise?.country);
    if (!numero) return { message: "Numéro illisible : la demande d'avis ne partira pas." };
    const r = await programmerApresService(repo, fiche, { numero, nom: rdv.clientName });
    return r.ok ? { prevueLe: r.prevueLe.toISOString() } : { message: r.message };
  } catch (erreur) {
    console.error(`[avis] programmation échouée pour ${fiche.id} :`, erreur);
    return { message: "La demande d'avis n'a pas pu être programmée." };
  }
}

/**
 * Ajoute un rendez-vous à la main.
 *
 * Sans cette entrée, l'agenda ne se remplissait que par l'assistant : l'artisan
 * qui prend ses rendez-vous au téléphone gardait son carnet, et la demande d'avis
 * automatique n'avait rien à suivre.
 */
export async function POST(request: NextRequest) {
  const session = await verifySession(request.cookies.get(sessionCookie.name)?.value);
  if (!session) {
    return NextResponse.json({ error: "Connectez-vous d'abord." }, { status: 401 });
  }
  const corps = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const texte = (cle: string, max: number) =>
    typeof corps?.[cle] === "string" ? (corps[cle] as string).trim().slice(0, max) : "";

  const repo = getRepo();
  const fiche = await repo.findProfileForUser(session.uid, texte("ficheId", 100));
  if (!fiche) return NextResponse.json({ error: "Fiche introuvable." }, { status: 404 });
  const entreprise = await repo.getCompanyForProfile(fiche.id);
  const arret = refusSiArrete(entreprise);
  if (arret) return arret;
  if (entreprise?.planId !== "professionnel") {
    return NextResponse.json(
      { error: "L'agenda est inclus dans la formule Professionnel." },
      { status: 403 },
    );
  }

  const nom = texte("nom", 120);
  const quand = new Date(texte("quand", 40));
  if (!nom || Number.isNaN(quand.getTime())) {
    return NextResponse.json({ error: "Indiquez le nom, le jour et l'heure." }, { status: 400 });
  }
  const numero = normaliserNumero(texte("telephone", 40), entreprise.country);
  if (!numero) {
    return NextResponse.json(
      { error: "Ce numéro ne semble pas valide. Format attendu : 079 123 45 67." },
      { status: 400 },
    );
  }
  await repo.creerRendezVous({
    profileId: fiche.id,
    clientName: nom,
    clientPhone: numero,
    requestedAt: quand,
    details: texte("details", 500) || null,
  });
  return NextResponse.json({ ok: true });
}
