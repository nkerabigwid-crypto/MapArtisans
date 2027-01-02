// PAS de `import "server-only"` ici, volontairement : ce module est aussi
// importé par workers/reviewWorker.ts, qui tourne comme un processus Node
// autonome, hors du bundler de Next. Le paquet `server-only` lève de façon
// INCONDITIONNELLE dès qu'il est chargé ailleurs que sous le bundler de Next.
import { Worker, type Job } from "bullmq";
import { getRedisConnection } from "./connection";
import { REVIEW_REPLY_QUEUE, type ReviewReplyJobData } from "./reviewQueue";
import { getRepo, type Repo } from "@/lib/server/repo";
import type { ReplyGenerator } from "@/lib/server/ai/openai";
import { demanderAccord, preparerReponse } from "@/lib/server/avis/reponse";
import type { EmailSender } from "@/lib/server/email/sender";

export interface ReviewWorkerDeps {
  repo?: Repo;
  generator?: ReplyGenerator;
  sender?: EmailSender;
}

/**
 * Traite un avis : l'IA écrit la réponse, et le client reçoit « votre OK ? ».
 *
 * CE PROGRAMME NE PUBLIE JAMAIS, bon avis comme mauvais. Il a longtemps publié
 * tout seul les avis de 4 et 5 étoiles : personne ne l'a vu, l'accès de Google
 * n'étant pas ouvert. La publication n'a lieu qu'au OK (avis/reponse.ts).
 */
export async function processReviewReplyJob(
  data: ReviewReplyJobData,
  deps: ReviewWorkerDeps = {},
): Promise<void> {
  const repo = deps.repo ?? getRepo();
  const review = await repo.getReviewById(data.reviewId);
  if (!review) throw new Error(`Avis introuvable : ${data.reviewId}`);

  // Revérifié à l'exécution, pas seulement à la mise en file : entre-temps le
  // client a pu répondre lui-même sur Google, refuser, ou couper le réglage.
  if (review.status !== "pending" || review.demandeLe || review.accordLe || review.refusLe) return;
  if (review.disparuLe) return;
  const profile = await repo.getProfileById(review.googleProfileId);
  if (!profile) throw new Error(`Fiche introuvable pour l'avis ${data.reviewId}`);
  if (!profile.aiAutoReply) return;

  let avis = review;
  // Un brouillon déjà écrit est repris : le refaire serait payer l'IA deux fois
  // parce que l'e-mail, lui, n'était pas parti.
  if (!avis.aiReplyDraft) {
    const r = await preparerReponse(
      repo,
      profile.id,
      { auteur: review.reviewerName, note: review.rating, texte: review.comment },
      { generateur: deps.generator },
      review,
    );
    if (!r.ok) throw new Error(`Entreprise introuvable pour la fiche ${profile.id}`);
    avis = r.avis;
  }
  await demanderAccord(repo, avis, { sender: deps.sender });
}

/** Démarre le worker BullMQ. Processus long, à exécuter séparément de l'app web. */
export function createReviewWorker(deps: ReviewWorkerDeps = {}): Worker<ReviewReplyJobData> {
  return new Worker<ReviewReplyJobData>(
    REVIEW_REPLY_QUEUE,
    async (job: Job<ReviewReplyJobData>) => processReviewReplyJob(job.data, deps),
    { connection: getRedisConnection(), concurrency: 3 },
  );
}
