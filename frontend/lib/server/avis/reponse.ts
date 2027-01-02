// PAS de `import "server-only"` : même raison que les autres modules de
// lib/server/ — voir la note détaillée dans ai/openai.ts.
import { identiteEditeur } from "@/lib/legal";
import { openAiReplyGenerator, type ReplyGenerator } from "@/lib/server/ai/openai";
import { resolveEmailSender, type EmailSender } from "@/lib/server/email/sender";
import { deGoogle } from "@/lib/server/google/avis";
import { publierReponse } from "@/lib/server/google/lecture";
import type { Repo, ReviewRecord } from "@/lib/server/repo";
import { SITE_URL } from "@/lib/site";
import { composeEmailAPublier, composeEmailAccord } from "./email";
import { jetonAvis } from "./jeton";

/**
 * Répondre à un avis.
 *
 * Déo, 30.12.2026 : l'assistant écrit la réponse, positive ou négative, le
 * client la reçoit par e-mail, et dès qu'il dit OK nous la publions.
 *
 * S'il a connecté son compte Google, la lecture et la publication passent par
 * l'API. Sinon une personne qu'il a ajoutée comme gestionnaire les fait à la
 * main, jamais un programme qui cliquerait à sa place dans Google.
 */

/** Google compte en octets, et un « é » en prend deux. */
const OCTETS_MAX = 4096;

export interface AvisSaisi {
  auteur: string | null;
  note: 1 | 2 | 3 | 4 | 5;
  texte: string | null;
}

/** Vérifie ce qui a été tapé ou collé. `null` si la note manque. */
export function lireAvisSaisi(corps: Record<string, unknown> | null): AvisSaisi | null {
  const note = Number(corps?.note);
  if (!Number.isInteger(note) || note < 1 || note > 5) return null;
  const propre = (v: unknown, max: number) =>
    (typeof v === "string" ? v.trim().slice(0, max) : "") || null;
  return {
    auteur: propre(corps?.auteur, 120),
    note: note as AvisSaisi["note"],
    texte: propre(corps?.texte, 4000),
  };
}

type Resultat =
  | { ok: true; avis: ReviewRecord }
  | { ok: false; raison: "fiche-introuvable" | "deja-saisi" };

/** Écrit la réponse et l'enregistre. Rien n'est envoyé ni publié ici. */
export async function preparerReponse(
  repo: Repo,
  profileId: string,
  saisi: AvisSaisi,
  deps: { generateur?: ReplyGenerator } = {},
  /** L'avis déjà enregistré, s'il a été lu chez Google. */
  existant?: ReviewRecord,
): Promise<Resultat> {
  const [fiche, entreprise] = await Promise.all([
    repo.getProfileById(profileId),
    repo.getCompanyForProfile(profileId),
  ]);
  if (!fiche || !entreprise) return { ok: false, raison: "fiche-introuvable" };

  const draft = await (deps.generateur ?? openAiReplyGenerator).generateReply({
    reviewerName: saisi.auteur,
    rating: saisi.note,
    comment: saisi.texte,
    tradeType: entreprise.tradeType,
    city: fiche.city,
    businessName: fiche.businessName,
  });
  if (existant) {
    await repo.saveReviewDraft(existant.id, draft);
    return { ok: true, avis: { ...existant, aiReplyDraft: draft } };
  }
  const avis = await repo.creerAvis({
    profileId,
    reviewerName: saisi.auteur,
    rating: saisi.note,
    comment: saisi.texte,
    draft,
  });
  return avis ? { ok: true, avis } : { ok: false, raison: "deja-saisi" };
}

/** Envoie (ou renvoie) au client l'avis et la réponse proposée. */
export async function demanderAccord(
  repo: Repo,
  avis: ReviewRecord,
  deps: { sender?: EmailSender } = {},
): Promise<void> {
  const fiche = await repo.getProfileById(avis.googleProfileId);
  const entreprise = await repo.getCompanyForProfile(avis.googleProfileId);
  const client = entreprise ? await repo.findUserById(entreprise.userId) : null;
  if (!fiche || !client) throw new Error(`Client introuvable pour l'avis ${avis.id}`);
  await (deps.sender ?? resolveEmailSender()).send(
    composeEmailAccord({
      to: client.email,
      businessName: fiche.businessName,
      reviewerName: avis.reviewerName,
      rating: avis.rating,
      comment: avis.comment,
      reponse: avis.aiReplyDraft ?? "",
      lien: `${SITE_URL}/avis/${jetonAvis(avis.id)}`,
      relance: Boolean(avis.demandeLe),
    }),
  );
  await repo.noterDemandeAccord(avis.id);
}

/**
 * Enregistre la décision du client, puis publie sa réponse s'il a dit OK.
 *
 * Par l'API si son compte Google est connecté. Sinon, ou si Google ne répond
 * pas, nous recevons un e-mail pour la coller à la main. Aucun des deux échecs
 * ne perd rien : l'accord est enregistré, et la réponse attend dans la console.
 */
export async function enregistrerDecision(
  repo: Repo,
  avis: ReviewRecord,
  decision: { accord: boolean; texte?: unknown },
  deps: { sender?: EmailSender; publier?: typeof publierReponse } = {},
): Promise<{ ok: true; envoyee: boolean } | { ok: false; raison: string }> {
  if (avis.disparuLe) return { ok: false, raison: "Cet avis n'est plus sur Google." };
  let texte: string | undefined;
  if (decision.accord) {
    texte = (typeof decision.texte === "string" ? decision.texte : (avis.aiReplyDraft ?? "")).trim();
    if (texte.length < 2) return { ok: false, raison: "La réponse est vide." };
    if (Buffer.byteLength(texte) > OCTETS_MAX) return { ok: false, raison: "La réponse est trop longue." };
  }
  if (!(await repo.deciderReponse(avis.id, { accord: decision.accord, texte }))) {
    return { ok: false, raison: "Votre accord est déjà enregistré pour cet avis." };
  }
  if (!decision.accord) return { ok: true, envoyee: false };
  if (deGoogle(avis)) {
    try {
      if (await (deps.publier ?? publierReponse)(repo, avis)) return { ok: true, envoyee: true };
    } catch (erreur) {
      console.error("[avis] Google n'a pas pris la réponse :", erreur);
    }
    if ((await repo.getReviewById(avis.id))?.refuseeGoogleLe) {
      return { ok: false, raison: "Google n'a pas accepté ce texte. Changez-le et renvoyez-le." };
    }
  }
  const nous = identiteEditeur()?.email;
  if (nous) {
    const fiche = await repo.getProfileById(avis.googleProfileId);
    await (deps.sender ?? resolveEmailSender())
      .send(
        composeEmailAPublier({
          to: nous,
          businessName: fiche?.businessName ?? "",
          reviewerName: avis.reviewerName,
          rating: avis.rating,
          comment: avis.comment,
          reponse: texte ?? "",
        }),
      )
      .catch((e: unknown) => console.error("[avis] alerte « à publier » non envoyée :", e));
  }
  return { ok: true, envoyee: false };
}
