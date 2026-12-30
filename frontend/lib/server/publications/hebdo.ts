// PAS de `import "server-only"` : importé par workers/, hors du bundler Next.
import type { Repo } from "@/lib/server/repo";
import { accesAutorise, type EtatAbonnement } from "@/lib/server/essai";
import { openAiPostGenerator, type PostGenerator, type SujetPost } from "@/lib/server/ai/posts";
import { resolveEmailSender, type EmailSender } from "@/lib/server/email/sender";
import { fenetreRapportHebdo } from "@/lib/server/queue/planification";
import { isoWeekKey } from "@/lib/server/queue/reportQueue";
import { resolveTradeOrDefault } from "@/lib/trades";
import { composeEmailPublication } from "./email";

/**
 * Une publication par semaine, écrite et envoyée par e-mail à l'artisan.
 *
 * SEULEMENT « CONSEIL » ET « SAISON »
 *
 * Les autres sujets affirment un fait : une intervention récente, une
 * disponibilité en urgence, des communes desservies. Sans l'artisan pour le
 * donner, le modèle l'inventerait — et une intervention inventée sur une fiche
 * Google est un mensonge signé de son nom. Ces sujets restent disponibles dans
 * son écran, où il fournit lui-même les précisions.
 */
export const SUJETS_AUTOMATIQUES: SujetPost[] = ["conseil", "saison"];

/** Une génération prend quelques secondes : on n'arrête pas le tour pour cent. */
const MAX_PAR_PASSAGE = 5;

export async function preparerPublicationsHebdo(
  repo: Repo,
  deps: { generateur?: PostGenerator; sender?: EmailSender; maintenant?: Date } = {},
): Promise<{ preparees: number; envoyees: number }> {
  const maintenant = deps.maintenant ?? new Date();
  let preparees = 0;
  let envoyees = 0;
  if (!fenetreRapportHebdo(maintenant)) return { preparees, envoyees };

  const semaine = isoWeekKey(maintenant);
  const sujet = SUJETS_AUTOMATIQUES[Number(semaine.slice(-2)) % SUJETS_AUTOMATIQUES.length];

  for (const f of await repo.listerFichesPourVideo()) {
    if (preparees >= MAX_PAR_PASSAGE) break;
    if (f.planId !== "professionnel") continue;
    if (!accesAutorise(f as EtatAbonnement, maintenant).travailler) continue;
    // La publication enregistrée EST le verrou : une par semaine, y compris si
    // l'artisan en a déjà demandé une lui-même.
    const deja = await repo.listerPosts(f.googleProfileId, 30);
    if (deja.some((p) => isoWeekKey(p.createdAt) === semaine)) continue;

    try {
      const contenu = await (deps.generateur ?? openAiPostGenerator).generate({
        businessName: f.businessName,
        city: f.city,
        tradeType: resolveTradeOrDefault(f.tradeType).value,
        sujet,
      });
      await repo.creerPost({
        profileId: f.googleProfileId,
        content: contenu,
        topicTag: sujet,
        scheduledAt: maintenant,
      });
      preparees += 1;

      const entreprise = await repo.getCompanyForProfile(f.googleProfileId);
      const utilisateur = entreprise ? await repo.findUserById(entreprise.userId) : null;
      if (!utilisateur) continue;
      await (deps.sender ?? resolveEmailSender()).send(
        composeEmailPublication({ to: utilisateur.email, businessName: f.businessName, contenu }),
      );
      envoyees += 1;
    } catch (erreur) {
      // Si seul l'e-mail a échoué, la publication reste dans son écran : on ne
      // la réécrit pas, il en aurait deux.
      console.error(`[publications] ${f.googleProfileId} :`, erreur);
    }
  }
  return { preparees, envoyees };
}
