import { NextResponse, type NextRequest } from "next/server";
import { refusSiArrete } from "@/lib/server/acces/abonnement";
import { getRepo } from "@/lib/server/repo";
import { verifySession, sessionCookie } from "@/lib/server/session";
import { motsClesMax } from "@/lib/data";
import { permisAujourdhui } from "@/lib/server/quotaJour";

export const runtime = "nodejs";

/** Chaque mot-clé ajouté déclenche un relevé : en changer dix fois par jour coûte. */
const AJOUTS_PAR_JOUR = 10;

function nettoyer(brut: unknown): string {
  return typeof brut === "string"
    ? brut.trim().replace(/\s+/g, " ").toLowerCase().slice(0, 80)
    : "";
}

async function preparer(request: NextRequest) {
  const session = await verifySession(request.cookies.get(sessionCookie.name)?.value);
  if (!session) {
    return { erreur: NextResponse.json({ error: "Connectez-vous d'abord." }, { status: 401 }) };
  }
  const corps = (await request.json().catch(() => null)) as {
    profileId?: unknown;
    motCle?: unknown;
    remplace?: unknown;
  } | null;
  const motCle = nettoyer(corps?.motCle);
  if (typeof corps?.profileId !== "string" || motCle.length < 3) {
    return { erreur: NextResponse.json({ error: "Mot-clé trop court." }, { status: 400 }) };
  }
  const repo = getRepo();
  const fiche = await repo.findProfileForUser(session.uid, corps.profileId);
  if (!fiche) {
    return { erreur: NextResponse.json({ error: "Fiche introuvable." }, { status: 404 }) };
  }
  return { repo, fiche, motCle, remplace: nettoyer(corps.remplace), userId: session.uid };
}

export async function POST(request: NextRequest) {
  const c = await preparer(request);
  if ("erreur" in c) return c.erreur;

  const entreprise = await c.repo.getCompanyForProfile(c.fiche.id);
  const arret = refusSiArrete(entreprise);
  if (arret) return arret;
  const plafond = motsClesMax(entreprise?.planId ?? "basique");
  const suivis = (await c.repo.listerMotsClesSuivis(c.fiche.id)).map((m) => m.motCle);
  // « À la place de » : un seul appel, pour ne jamais retirer l'ancien mot-clé
  // sans avoir pu ajouter le nouveau. Ses relevés restent en base.
  const remplace = suivis.includes(c.remplace) && c.remplace !== c.motCle ? c.remplace : null;
  if (suivis.length - (remplace ? 1 : 0) >= plafond) {
    return NextResponse.json(
      {
        error:
          plafond === 1
            ? "La formule Basique suit un mot-clé. Retirez celui-ci pour en changer, ou passez à Essentiel pour en suivre cinq."
            : `Votre formule suit ${plafond} mots-clés. Retirez-en un pour en ajouter un autre.`,
      },
      { status: 403 },
    );
  }
  if (!(await permisAujourdhui(`motcle:${c.userId}`, AJOUTS_PAR_JOUR))) {
    return NextResponse.json(
      { error: "Trop de changements aujourd'hui. Réessayez demain." },
      { status: 429 },
    );
  }
  await c.repo.creerMotCleSuivi(c.fiche.id, c.motCle);
  if (remplace) await c.repo.retirerMotCleSuivi(c.fiche.id, remplace);
  return NextResponse.json({ ok: true, motCle: c.motCle });
}

export async function DELETE(request: NextRequest) {
  const c = await preparer(request);
  if ("erreur" in c) return c.erreur;
  await c.repo.retirerMotCleSuivi(c.fiche.id, c.motCle);
  return NextResponse.json({ ok: true });
}
