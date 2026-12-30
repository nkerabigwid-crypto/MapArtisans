// PAS de `import "server-only"` : même raison que les autres modules de
// lib/server/ — voir la note détaillée dans ai/openai.ts.
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Lien « votre OK ? » envoyé par e-mail.
 *
 * Signé, et non enregistré : la relance porte ainsi le MÊME lien que le premier
 * message, et celui des deux que le client ouvre marche toujours. Il n'ouvre
 * qu'un avis, déjà public, et ne permet que d'accepter ou de refuser sa réponse.
 */
function signature(id: string): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET absente ou trop courte.");
  return createHmac("sha256", secret).update(`accord-avis:${id}`).digest("base64url");
}

export function jetonAvis(id: string): string {
  return `${id}.${signature(id)}`;
}

/** Identifiant de l'avis, ou `null` si le lien n'est pas de nous. */
export function lireJetonAvis(jeton: unknown): string | null {
  const m = typeof jeton === "string" ? jeton.match(/^([0-9a-f-]{36})\.([\w-]{43})$/) : null;
  if (!m) return null;
  return timingSafeEqual(Buffer.from(m[2]), Buffer.from(signature(m[1]))) ? m[1] : null;
}
