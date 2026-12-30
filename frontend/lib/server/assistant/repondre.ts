// PAS de `import "server-only"` : même raison que les autres modules de
// lib/server/ — voir la note détaillée dans ai/openai.ts.
import OpenAI from "openai";
import {
  FICHE_REPONSE,
  buildSystemPrompt,
  encadrerMessageVisiteur,
  heureSuisse,
  nettoyerQuestion,
  rappelDate,
  validerRendezVous,
  type ContexteAssistant,
  type FicheRemplie,
  type RendezVousDetecte,
} from "./conversation";
import { classifyOpenAiError } from "@/lib/server/ai/openai";

/**
 * Un tour de conversation de l'assistant.
 *
 * Le tour est SANS ÉTAT. L'historique arrive du client à chaque appel plutôt
 * que d'être conservé côté serveur : conserver des conversations de visiteurs
 * créerait une obligation de protection des données sans contrepartie. La
 * mémoire du dialogue vit dans le navigateur du visiteur ; celle qui dure, dans
 * les réponses de l'entreprise.
 */

export interface TourAssistant {
  role: "user" | "assistant";
  content: string;
}

export interface ReponseAssistant {
  reponse: string;
  rendezVous: RendezVousDetecte | null;
  /** Question que l'entreprise devra compléter, ou `null`. */
  questionOuverte: string | null;
}

export interface DepsAssistant {
  client?: OpenAI;
}

/**
 * Nombre de tours d'historique retenus.
 *
 * Vingt-quatre, soit une douzaine d'échanges : l'assistant se souvient de tout un
 * dialogue, et du précédent quand le visiteur revient. Au-delà, la dépense croît
 * à chaque message alors que le contexte utile, lui, ne bouge plus — et un
 * historique long est aussi le moyen le plus simple de noyer les consignes
 * système sous du texte choisi par le visiteur.
 */
export const TOURS_MAX = 24;

/**
 * L'historique arrive du navigateur : un tour « assistant » peut avoir été écrit
 * par n'importe qui. Sa longueur est bornée comme celle d'un message.
 */
const TOUR_ASSISTANT_MAX = 1_500;

/**
 * Choisi au banc d'essai du 30.12.2026, douze conversations jouées trois fois :
 * gpt-5.4-mini 36/36, gpt-4.1-mini 30/36, gpt-4o-mini 24/36. Ce dernier répondait
 * en français à un Allemand et annonçait des rendez-vous qu'il n'avait pas pris.
 */
const MODELE = "gpt-5.4-mini";

function clientOpenAi(deps: DepsAssistant): OpenAI {
  if (deps.client) return deps.client;
  const cle = process.env.OPENAI_API_KEY;
  if (!cle) throw new Error("OPENAI_API_KEY absente.");
  return new OpenAI({ apiKey: cle });
}

export async function repondreAuVisiteur(
  input: {
    contexte: ContexteAssistant;
    message: string;
    historique?: TourAssistant[];
    /** Pays de l'entreprise, pour lire les numéros tapés sans indicatif. */
    pays?: string;
  },
  deps: DepsAssistant = {},
): Promise<ReponseAssistant> {
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: `${buildSystemPrompt(input.contexte)}\n\n${rappelDate()}` },
    // L'historique est tronqué AVANT d'être envoyé, et chaque message du
    // visiteur reste encadré : un tour ancien reste du texte d'inconnu.
    ...(input.historique ?? []).slice(-TOURS_MAX).map((t) =>
      t.role === "user"
        ? { role: "user" as const, content: encadrerMessageVisiteur(t.content) }
        : { role: "assistant" as const, content: t.content.slice(0, TOUR_ASSISTANT_MAX) },
    ),
    { role: "user", content: encadrerMessageVisiteur(input.message) },
  ];

  try {
    const client = clientOpenAi(deps);
    const demander = async (suite: OpenAI.Chat.ChatCompletionMessageParam[]) => {
      const completion = await client.chat.completions.create({
        model: MODELE,
        messages: suite,
        response_format: FICHE_REPONSE,
        // Aucune réflexion préalable : la fiche en tient lieu, et le visiteur
        // attend devant son écran.
        reasoning_effort: "none",
        max_completion_tokens: 900,
      });
      return lireFiche(completion.choices[0]?.message?.content);
    };

    const fiche = await demander(messages);
    if (!fiche) return { reponse: SANS_REPONSE, rendezVous: null, questionOuverte: null };

    const questionOuverte =
      fiche.sujet === "entreprise" && !fiche.reponse_connue
        ? nettoyerQuestion(fiche.question_a_transmettre)
        : null;

    const d = fiche.demande;
    if (!d?.voulue || !d.nom || !d.telephone || !d.moment) {
      return { reponse: fiche.reponse, rendezVous: null, questionOuverte };
    }

    const verdict = validerRendezVous(
      {
        clientName: d.nom,
        clientPhone: d.telephone,
        // Le client parle à l'heure de sa montre, pas en temps universel.
        requestedAt: (heureSuisse(d.moment)?.toISOString() ?? d.moment),
        details: d.motif ?? undefined,
      },
      new Date(),
      input.pays,
    );
    if (verdict.ok) {
      return { reponse: fiche.reponse, rendezVous: verdict.valeur, questionOuverte };
    }

    /*
     * La demande a l'air complète, mais elle est inutilisable : numéro trop
     * court, jour déjà passé. Le modèle vient d'écrire « c'est transmis » ; le
     * laisser dire perdrait un vrai client. On lui rend le motif du refus.
     */
    console.warn(`[assistant] rendez-vous rejeté : ${verdict.raison}`);
    const reprise = await demander([
      ...messages,
      {
        role: "system",
        content:
          `La demande n'est PAS transmise : ${verdict.raison}. Explique-le au client en une ` +
          "phrase et redemande seulement cette information.",
      },
    ]).catch(() => null);
    return {
      reponse: reprise?.reponse ?? "Il me manque un numéro ou une date valable. Pouvez-vous les redonner ?",
      rendezVous: null,
      questionOuverte,
    };
  } catch (err) {
    classifyOpenAiError(err);
  }
}

const SANS_REPONSE = "Je n'ai pas de réponse à cette question. Contactez directement l'entreprise.";

/** Lit la fiche. `null` si elle est coupée ou illisible. */
function lireFiche(brut: string | null | undefined): FicheRemplie | null {
  try {
    const f = JSON.parse(brut ?? "") as FicheRemplie;
    return typeof f?.reponse === "string" && f.reponse.trim() ? f : null;
  } catch {
    return null;
  }
}
