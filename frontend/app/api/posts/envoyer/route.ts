import { NextResponse, type NextRequest } from "next/server";
import { refusSiArrete } from "@/lib/server/acces/abonnement";
import { getRepo } from "@/lib/server/repo";
import { verifySession, sessionCookie } from "@/lib/server/session";
import { resolveEmailSender } from "@/lib/server/email/sender";
import { composeEmailPublication } from "@/lib/server/publications/email";
import { permisAujourdhui } from "@/lib/server/quotaJour";

export const runtime = "nodejs";

const ENVOIS_PAR_JOUR = 20;

/**
 * Envoie une publication à l'artisan, sur SON adresse de compte.
 *
 * L'adresse n'est pas un paramètre : l'accepter ferait de cette route un moyen
 * d'écrire à n'importe qui depuis notre domaine.
 */
export async function POST(request: NextRequest) {
  const session = await verifySession(request.cookies.get(sessionCookie.name)?.value);
  if (!session) {
    return NextResponse.json({ error: "Connectez-vous d'abord." }, { status: 401 });
  }
  const corps = (await request.json().catch(() => null)) as {
    ficheId?: unknown;
    postId?: unknown;
  } | null;
  if (typeof corps?.ficheId !== "string" || typeof corps.postId !== "string") {
    return NextResponse.json({ error: "Champs manquants." }, { status: 400 });
  }

  const repo = getRepo();
  const [fiche, utilisateur] = await Promise.all([
    repo.findProfileForUser(session.uid, corps.ficheId),
    repo.findUserById(session.uid),
  ]);
  if (!fiche || !utilisateur) {
    return NextResponse.json({ error: "Fiche introuvable." }, { status: 404 });
  }
  const arret = refusSiArrete(await repo.getCompanyForProfile(fiche.id));
  if (arret) return arret;
  const post = (await repo.listerPosts(fiche.id, 50)).find((p) => p.id === corps.postId);
  if (!post) {
    return NextResponse.json({ error: "Publication introuvable." }, { status: 404 });
  }

  try {
    if (!(await permisAujourdhui(`email-post:${session.uid}`, ENVOIS_PAR_JOUR))) {
      return NextResponse.json(
        { error: "Trop d'envois aujourd'hui. Réessayez demain." },
        { status: 429 },
      );
    }
    await resolveEmailSender().send(
      composeEmailPublication({
        to: utilisateur.email,
        businessName: fiche.businessName,
        contenu: post.content,
      }),
    );
    return NextResponse.json({ ok: true, adresse: utilisateur.email });
  } catch (erreur) {
    console.error("[posts] e-mail échoué :", erreur);
    return NextResponse.json(
      { error: "L'e-mail n'est pas parti. Copiez le texte ou réessayez dans un moment." },
      { status: 503 },
    );
  }
}
