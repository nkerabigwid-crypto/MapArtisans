// PAS de `import "server-only"` : même raison que les autres modules de
// lib/server/ — voir la note détaillée dans ai/openai.ts.
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Liens envoyés par e-mail et ouverts sans connexion.
 *
 * Signés, et non enregistrés : la relance porte ainsi le MÊME lien que le premier
 * message, et celui des deux que le client ouvre marche toujours.
 *
 * L'usage entre dans la signature : le lien d'un avis (accepter ou refuser une
 * réponse, sur un avis déjà public) n'ouvre pas le questionnaire de la fiche, et
 * inversement.
 */
type Usage = "accord-avis" | "infos-fiche";

function signature(usage: Usage, id: string): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET absente ou trop courte.");
  return createHmac("sha256", secret).update(`${usage}:${id}`).digest("base64url");
}

function lire(usage: Usage, jeton: unknown): string | null {
  const m = typeof jeton === "string" ? jeton.match(/^([0-9a-f-]{36})\.([\w-]{43})$/) : null;
  if (!m) return null;
  return timingSafeEqual(Buffer.from(m[2]), Buffer.from(signature(usage, m[1]))) ? m[1] : null;
}

export const jetonAvis = (id: string) => `${id}.${signature("accord-avis", id)}`;
/** Identifiant de l'avis, ou `null` si le lien n'est pas de nous. */
export const lireJetonAvis = (jeton: unknown) => lire("accord-avis", jeton);

export const jetonFiche = (companyId: string) => `${companyId}.${signature("infos-fiche", companyId)}`;
/** Identifiant de l'entreprise, ou `null` si le lien n'est pas de nous. */
export const lireJetonFiche = (jeton: unknown) => lire("infos-fiche", jeton);
