// PAS de `import "server-only"` : même raison que les autres modules de
// lib/server/ — voir la note détaillée dans ai/openai.ts.
import type { NextRequest } from "next/server";
import { assistantInclus } from "@/lib/data";
import { accesAutorise } from "@/lib/server/essai";
import { normaliserOrigine } from "./access";
import type {
  AssistantSettingsRecord,
  CompanyRecord,
  GoogleProfileRecord,
  Repo,
} from "@/lib/server/repo";

/** Questions sans réponse gardées pour l'artisan. Au-delà, l'écran serait illisible. */
export const QUESTIONS_OUVERTES_MAX = 30;

/** Questions-réponses qu'une entreprise peut écrire. */
export const FAQ_MAX_ENTREES = 80;

export interface AssistantOuvert {
  reglages: AssistantSettingsRecord;
  fiche: GoogleProfileRecord;
  entreprise: CompanyRecord;
}

/**
 * L'assistant derrière cette clé peut-il travailler ?
 *
 * La formule et l'abonnement n'étaient PAS vérifiés : une fenêtre collée pendant
 * l'essai aurait continué de répondre, à nos frais, des mois après la
 * résiliation.
 */
export async function assistantOuvert(repo: Repo, cle: string): Promise<AssistantOuvert | null> {
  const reglages = await repo.findAssistantSettings(cle);
  if (!reglages?.isActive) return null;
  const fiche = await repo.getProfileById(reglages.googleProfileId);
  const entreprise = fiche ? await repo.getCompanyForProfile(fiche.id) : null;
  if (!fiche || !entreprise || !assistantInclus(entreprise.planId)) return null;
  return accesAutorise(entreprise).travailler ? { reglages, fiche, entreprise } : null;
}

/** Nom d'hôte sous lequel CETTE requête nous est parvenue. */
export function hoteDeLaRequete(request: NextRequest): string | null {
  return normaliserOrigine(request.headers.get("host"));
}
