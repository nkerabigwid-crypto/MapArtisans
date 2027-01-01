import { NextResponse, type NextRequest } from "next/server";
import { verifySession, sessionCookie } from "@/lib/server/session";
import { getRepo } from "@/lib/server/repo";
import { encryptToken } from "@/lib/server/crypto";
import { echangerCode, lireConfig } from "@/lib/server/google/oauth";
import { COOKIE_ETAT, verifierEtat } from "@/lib/server/google/etat";
import { listerEtablissements, trouverFiche } from "@/lib/server/google/etablissements";
import { lireUneFiche } from "@/lib/server/google/lecture";
import { SITE_URL } from "@/lib/site";

export const runtime = "nodejs";

/** Retour vers le tableau de bord, en effaçant toujours le cookie d'état. */
function retour(motif: string) {
  const reponse = NextResponse.redirect(
    new URL(`/tableau-de-bord?google=${motif}`, SITE_URL),
  );
  reponse.cookies.set(COOKIE_ETAT, "", {
    path: "/api/auth/google",
    maxAge: 0,
  });
  return reponse;
}

/**
 * Retour de Google après consentement : sa fiche devient connectée.
 *
 * Il l'a déjà retrouvée par son nom et sa ville, avec ses clients et ses relevés.
 * On relie CETTE fiche, et aucune autre du même compte Google : en relier six
 * d'un coup, comme avant, dépassait la formule et mélangeait les entreprises.
 *
 * Toutes les issues d'échec renvoient un motif générique côté URL : le détail
 * part dans les journaux du serveur. Un message précis afficherait à un tiers
 * l'état interne du flux, précisément ce qu'il cherche à sonder.
 */
export async function GET(request: NextRequest) {
  const session = await verifySession(
    request.cookies.get(sessionCookie.name)?.value,
  );
  if (!session) return NextResponse.redirect(new URL("/connexion", SITE_URL));

  const params = request.nextUrl.searchParams;

  // L'artisan a pu cliquer « Annuler » sur l'écran de consentement : ce n'est
  // pas une erreur, et ça ne doit pas ressembler à une panne.
  const refus = params.get("error");
  if (refus) {
    console.info("[google] consentement refusé :", refus);
    return retour("annule");
  }

  const verdict = await verifierEtat({
    cookie: request.cookies.get(COOKIE_ETAT)?.value,
    stateRecu: params.get("state"),
    userId: session.uid,
  });
  if (!verdict.ok) {
    console.warn("[google] état rejeté :", verdict.raison);
    return retour("echec");
  }

  const code = params.get("code");
  if (!code) return retour("echec");

  try {
    const repo = getRepo();
    const fiche = (await repo.listProfilesForUser(verdict.etat.userId))[0];
    if (!fiche) return retour("sans-fiche");

    const jetons = await echangerCode({
      config: lireConfig(),
      code,
      codeVerifier: verdict.etat.codeVerifier,
    });
    // Sans jeton durable, tout s'arrêterait dans une heure sans que personne le
    // voie. Mieux vaut le dire maintenant.
    if (!jetons.refreshToken) return retour("echec");

    const etablissements = await listerEtablissements(jetons.accessToken);
    if (etablissements.length === 0) return retour("aucun-etablissement");
    const sienne = trouverFiche(etablissements, fiche);
    if (!sienne) return retour("autre-fiche");

    /*
     * Chiffré AVANT d'atteindre la base. C'est le secret le plus sensible du
     * produit : il vaut un accès durable à la fiche Google d'un client.
     */
    const reliee = await repo.relierFicheGoogle({
      profileId: fiche.id,
      compte: sienne.compte,
      locationId: sienne.locationId,
      refreshTokenEnc: await encryptToken(jetons.refreshToken),
    });
    if (!reliee) return retour("deja-reliee");

    try {
      await lireUneFiche(repo, fiche.id);
    } catch (erreur) {
      // La connexion, elle, a réussi : le planificateur relira dans cinq minutes.
      console.error("[google] première lecture échouée :", erreur);
    }
    return retour("connecte");
  } catch (erreur) {
    // Le message peut contenir la réponse brute de Google : il reste dans les
    // journaux, jamais dans l'URL du navigateur.
    console.error("[google] rattachement échoué :", erreur);
    return retour("echec");
  }
}
