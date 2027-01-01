// PAS de `import "server-only"` : importé par workers/, hors du bundler Next.

/**
 * Politique de traitement des avis — partagée par le worker et le générateur.
 *
 * La note ne décide que du TON : avec ancrage local pour un avis positif, sans
 * aucun mot-clé pour un avis négatif. Elle ne décide jamais de publier. Bon ou
 * mauvais, aucune réponse ne part sans le OK du client : c'est ce que nous lui
 * avons promis, et Google l'exige.
 */

/**
 * Note à partir de laquelle un avis est traité comme positif.
 *
 * 3 étoiles compte comme négatif : c'est une insatisfaction exprimée poliment,
 * et elle appelle la même prudence qu'un 1, sans aucune optimisation SEO.
 */
const NOTE_POSITIVE = 4;

export function estAvisPositif(rating: number): boolean {
  return rating >= NOTE_POSITIVE;
}

/** Où en est la réponse à un avis, du point de vue de l'entreprise. */
export type EtapeAvis = "a_valider" | "a_publier" | "en_ligne" | "sans_reponse";

export function etapeAvis(r: {
  status: string;
  aiReplyDraft: string | null;
  accordLe?: Date | null;
  refusLe?: Date | null;
}): EtapeAvis {
  if (r.status === "approved") return "en_ligne";
  if (r.accordLe) return "a_publier";
  return r.refusLe || !r.aiReplyDraft ? "sans_reponse" : "a_valider";
}
