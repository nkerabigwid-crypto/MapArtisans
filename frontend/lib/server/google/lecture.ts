// PAS de `import "server-only"` : importé par workers/, hors du bundler Next.
import { annoncerDisparitions } from "@/lib/server/avis/disparition";
import type { EmailSender } from "@/lib/server/email/sender";
import { accesAutorise } from "@/lib/server/essai";
import type { Repo, ReviewRecord } from "@/lib/server/repo";
import { ouvrirAcces } from "./acces";
import { deGoogle, fusionner, lireAvis, repondreAvis, type DepsGoogle } from "./avis";
import { googleConfigure } from "./oauth";

const HEURE_MS = 3600 * 1000;
/** Fiches lues par passage de cinq minutes : 120 à l'heure, loin du quota. */
const PAR_PASSAGE = 10;
/** Google interdit de garder ses contenus plus de trente jours sans les relire. */
const CONSERVATION_MS = 29 * 24 * HEURE_MS;

/** Lit les avis d'une fiche et met les nôtres à jour. `false` sans accès. */
export async function lireUneFiche(
  repo: Repo,
  profileId: string,
  deps: DepsGoogle & { sender?: EmailSender } = {},
): Promise<boolean> {
  const acces = await ouvrirAcces(repo, profileId, deps);
  if (!acces) return false;
  const { avis, complet } = await lireAvis(acces, deps);
  const disparus = await repo.listerAvisDisparus(profileId);
  const connus = [...(await repo.listReviewsForProfile(profileId, 100_000)), ...disparus];
  await repo.enregistrerLecture(
    profileId,
    fusionner(connus, avis, complet, `${acces.compte}/${acces.locationId}`),
    avis.map((a) => a.nom),
  );
  if (complet && disparus.length > 0) {
    // Un e-mail non parti ne fait pas échouer la lecture : il repart dans une heure.
    await annoncerDisparitions(repo, profileId, deps).catch((e: unknown) =>
      console.error(`[avis] disparition non annoncée pour la fiche ${profileId} :`, e),
    );
  }
  return true;
}

/** Une fois par heure et par client, tant qu'il est à jour de son abonnement. */
export async function lireAvisDus(repo: Repo, deps: DepsGoogle & { sender?: EmailSender } = {}) {
  const bilan = { lues: 0, echecs: 0 };
  if (!googleConfigure()) return bilan;
  const maintenant = Date.now();
  await repo.effacerAvisNonRelus(new Date(maintenant - CONSERVATION_MS));
  for (const id of await repo.reserverLecturesGoogle(new Date(maintenant + HEURE_MS), PAR_PASSAGE)) {
    try {
      const e = await repo.getCompanyForProfile(id);
      if (!e || !accesAutorise(e).travailler) continue;
      if (await lireUneFiche(repo, id, deps)) bilan.lues++;
    } catch (erreur) {
      bilan.echecs++;
      console.error(`[google] avis non lus pour la fiche ${id} :`, erreur);
    }
  }
  return bilan;
}

/**
 * Publie la réponse que le client vient d'accepter.
 *
 * `false` si la fiche n'est pas connectée, ou si Google n'a pas pris la réponse :
 * elle reste « à publier », et le passage suivant réessaie.
 */
export async function publierReponse(
  repo: Repo,
  avis: ReviewRecord,
  deps: DepsGoogle = {},
): Promise<boolean> {
  // Relu en base : c'est le OK enregistré qui autorise, pas celui qu'on nous passe.
  const a = await repo.getReviewById(avis.id);
  if (!a?.accordLe || !a.aiReplyDraft || !deGoogle(a) || a.disparuLe || a.status === "approved") {
    return false;
  }
  const acces = await ouvrirAcces(repo, a.googleProfileId, deps);
  if (!acces) return false;
  const etat = await repondreAvis(acces.jeton, a.googleReviewId, a.aiReplyDraft, deps);
  await repo.noterReponseEnvoyee(a.id, etat);
  return etat !== "refusee";
}

/** Les OK que Google n'a pas encore pris : panne, ou accès rétabli depuis. */
export async function publierEnAttente(repo: Repo, deps: DepsGoogle = {}): Promise<number> {
  if (!googleConfigure()) return 0;
  let parties = 0;
  for (const a of await repo.listerReponsesAEnvoyer(20)) {
    try {
      if (await publierReponse(repo, a, deps)) parties++;
    } catch (erreur) {
      console.error(`[google] réponse ${a.id} non publiée :`, erreur);
    }
  }
  return parties;
}
