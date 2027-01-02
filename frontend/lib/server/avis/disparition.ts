// PAS de `import "server-only"` : importé par workers/, hors du bundler Next.
import { resolveEmailSender, type EmailMessage, type EmailSender } from "@/lib/server/email/sender";
import { auClient } from "@/lib/server/fiche/email";
import { disparitionConfirmee } from "@/lib/server/google/avis";
import type { Repo, ReviewRecord } from "@/lib/server/repo";
import { estAvisPositif } from "@/lib/server/reviewPolicy";
import { SITE_URL } from "@/lib/site";

const jour = (d: Date) =>
  d.toLocaleDateString("fr-CH", { timeZone: "Europe/Zurich", day: "numeric", month: "long", year: "numeric" });

/** Au-delà, l'e-mail ne se lit plus. La page Avis, elle, les montre tous. */
const DETAILLES = 10;

function decrire(a: ReviewRecord): string {
  const etoiles = "★".repeat(a.rating) + "☆".repeat(5 - a.rating);
  const qui = `${a.reviewerName ?? "Un client"}${a.avisLe ? `, le ${jour(a.avisLe)}` : ""}`;
  return `${etoiles} ${qui} : ${a.comment ? `« ${a.comment} »` : "une note, sans texte."}`;
}

/**
 * Un ou plusieurs avis ne sont plus sur Google.
 *
 * On ne promet pas de les faire revenir : Google écrit qu'un avis retiré pour
 * ses règles n'est pas restauré (support.google.com/business/answer/10313341).
 * Et on ne dit pas qui l'a retiré : Google ne le dit pas non plus.
 */
export function composeEmailDisparition(input: {
  to: string;
  businessName: string;
  avis: ReviewRecord[];
}): EmailMessage {
  const { avis } = input;
  const un = avis.length === 1;
  const reste = avis.length - DETAILLES;
  return auClient(
    input.to,
    un
      ? `Un avis ${avis[0].rating} étoile${avis[0].rating > 1 ? "s" : ""} a disparu de votre fiche Google`
      : `${avis.length} avis ont disparu de votre fiche Google`,
    [
      un
        ? `Cet avis n'est plus sur la fiche Google de ${input.businessName} :`
        : `Ces avis ne sont plus sur la fiche Google de ${input.businessName} :`,
      ...avis.slice(0, DETAILLES).map(decrire),
      ...(reste > 0 ? [`Et ${reste} de plus, dans votre espace.`] : []),
      `Google ne dit pas pourquoi. Soit il ${un ? "l'a retiré" : "les a retirés"} pour ses règles, soit ${un ? "son auteur l'a effacé" : "leurs auteurs les ont effacés"}.`,
      ...(avis.some((a) => estAvisPositif(a.rating))
        ? [
            "Un avis retiré pour ses règles ne revient pas. Le plus utile : continuez à demander un avis à chaque client servi.",
            "Google vient de rétablir votre fiche après une suspension ? Son assistance peut alors vous aider : https://support.google.com/business/answer/10313341",
          ]
        : ["Vous n'avez rien à faire."]),
      "Gardez ce message si vous voulez en garder le texte. Notre copie est effacée au bout d'un mois au plus : Google l'exige.",
    ],
    { texte: "Ouvrir mon espace", lien: `${SITE_URL}/tableau-de-bord` },
  );
}

/** Un seul e-mail par fiche, et une seule fois par disparition. */
export async function annoncerDisparitions(
  repo: Repo,
  profileId: string,
  deps: { sender?: EmailSender } = {},
): Promise<void> {
  const fiche = await repo.getProfileById(profileId);
  const avis = (await repo.listerAvisDisparus(profileId)).filter(
    (a) => !a.disparuAnnonceLe && disparitionConfirmee(a, fiche?.googleAvisLusLe),
  );
  if (!fiche || avis.length === 0) return;
  const entreprise = await repo.getCompanyForProfile(profileId);
  const client = entreprise ? await repo.findUserById(entreprise.userId) : null;
  if (!client) throw new Error(`Client introuvable pour la fiche ${profileId}`);
  await (deps.sender ?? resolveEmailSender()).send(
    composeEmailDisparition({ to: client.email, businessName: fiche.businessName, avis }),
  );
  await repo.noterDisparitionsAnnoncees(avis.map((a) => a.id));
}
