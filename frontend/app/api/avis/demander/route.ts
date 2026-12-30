import { NextResponse, type NextRequest } from "next/server";
import { getRepo } from "@/lib/server/repo";
import { verifySession, sessionCookie } from "@/lib/server/session";
import { envoyerDemandeAvis } from "@/lib/server/sms/envoiAvis";
import { normaliserNumero } from "@/lib/server/sms/numero";

export const runtime = "nodejs";

/**
 * Envoie une demande d'avis à un client, après une intervention.
 *
 * CE QUE CETTE ROUTE NE FAIT PAS, ET NE FERA JAMAIS
 *
 * Elle ne demande pas si le client était satisfait, et n'accepte aucun
 * paramètre qui le laisserait entendre. Google interdit de solliciter
 * sélectivement les avis positifs : le jour où cette route accepterait un
 * champ « note » ou « satisfait », elle deviendrait l'outil de filtrage que
 * nous refusons de construire depuis le début.
 *
 * L'artisan envoie à TOUS ses clients, ou à aucun.
 */
export async function POST(request: NextRequest) {
  const session = await verifySession(request.cookies.get(sessionCookie.name)?.value);
  if (!session) {
    return NextResponse.json({ error: "Connectez-vous d'abord." }, { status: 401 });
  }

  let corps: unknown;
  try {
    corps = await request.json();
  } catch {
    return NextResponse.json({ error: "Requête illisible." }, { status: 400 });
  }

  const { clientPhone, profileId } = (corps ?? {}) as {
    clientPhone?: unknown;
    profileId?: unknown;
  };
  if (typeof clientPhone !== "string" || typeof profileId !== "string") {
    return NextResponse.json({ error: "Champs manquants." }, { status: 400 });
  }

  const repo = getRepo();
  // Le filtre par propriétaire est DANS la requête : un artisan ne peut pas
  // envoyer au nom de la fiche d'un autre.
  const fiche = await repo.findProfileForUser(session.uid, profileId);
  if (!fiche) {
    return NextResponse.json({ error: "Fiche introuvable." }, { status: 404 });
  }

  /*
   * Numéro normalisé UNE fois, puis utilisé partout : registre de
   * désabonnement, historique, envoi et trace. Sinon « 079 … » et « +4179… »
   * cohabiteraient en base, et un client désabonné sous une forme continuerait
   * de recevoir des SMS sous l'autre.
   */
  const entreprise = await repo.getCompanyForProfile(fiche.id);
  const numero = normaliserNumero(clientPhone, entreprise?.country);
  if (!numero) {
    return NextResponse.json(
      { error: "Ce numéro ne semble pas valide. Format attendu : 079 123 45 67." },
      { status: 400 },
    );
  }

  const r = await envoyerDemandeAvis(repo, fiche, numero);
  if (r.ok || r.raison === "envoi") {
    /*
     * L'échec est tracé lui aussi : l'historique documente la NON-SÉLECTION
     * exigée par Google. La trace est écrite APRÈS l'envoi — l'écrire avant
     * bloquerait le client trois mois sur un SMS jamais parti.
     */
    await repo.enregistrerDemandeAvis({
      profileId: fiche.id,
      clientPhone: numero,
      statut: r.ok ? "sent" : "failed",
      motifEchec: r.ok ? null : (r.detail ?? r.message).slice(0, 500),
    });
  }
  if (r.ok) return NextResponse.json({ ok: true });
  const statut = { plafond: 429, "acces-ferme": 403, "trop-long": 500, envoi: 503 } as const;
  return NextResponse.json(
    { error: r.message },
    { status: statut[r.raison as keyof typeof statut] ?? 400 },
  );
}
