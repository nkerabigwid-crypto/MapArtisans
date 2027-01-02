import type { PlanId } from "@/lib/data";
import type { Langue } from "@/lib/langue";

/**
 * Note de visibilité sur 100, calculée sur le relevé.
 *
 * Volontairement simple, et expliquée sous le chiffre : une note dont personne
 * ne sait d'où elle sort ne convainc que celui qui l'a inventée.
 */
export function noteVisibilite(positions: (number | null)[]): number {
  if (positions.length === 0) return 0;
  const points = positions.map((p): number => {
    if (p === null || p > 10) return 0;
    if (p === 1) return 100;
    return p <= 3 ? 80 : 40;
  });
  return Math.round(points.reduce((s, n) => s + n, 0) / positions.length);
}

const POURQUOI = {
  fr: {
    basique: (visibles: number, total: number) =>
      `Vous êtes déjà bien placé dans ${visibles} secteurs sur ${total}. L'essentiel est de ` +
      "continuer à recevoir des avis et de surveiller cette position chaque semaine.",
    essentiel: (manquants: number, total: number) =>
      `${manquants} secteurs sur ${total} vous échappent. Suivre cinq recherches au lieu d'une ` +
      "montre où l'on vous trouve et où l'on ne vous trouve pas, et le QR code aide à " +
      "recevoir plus d'avis.",
  },
  en: {
    basique: (visibles: number, total: number) =>
      `You are already well placed in ${visibles} of ${total} areas. What matters now is to ` +
      "keep receiving reviews and to watch this position every week.",
    essentiel: (manquants: number, total: number) =>
      `You are missing from the top 3 in ${manquants} of ${total} areas. Tracking five ` +
      "searches instead of one shows where people find you and where they don't, and the QR " +
      "code helps you get more reviews.",
  },
};

/**
 * La formule que l'audit conseille, et pourquoi.
 *
 * Jamais Professionnel d'office : son apport est de gérer la fiche et les réseaux
 * à la place du client, et un relevé de position ne dit rien de ce besoin. Le
 * conseiller sur une mauvaise position vendrait le plus cher pour une raison
 * fausse.
 */
export function conseillerFormule(
  visibles: number,
  total: number,
  langue: Langue = "fr",
): { id: PlanId; pourquoi: string } {
  const manquants = total - visibles;
  if (manquants <= 2) {
    return { id: "basique", pourquoi: POURQUOI[langue].basique(visibles, total) };
  }
  return { id: "essentiel", pourquoi: POURQUOI[langue].essentiel(manquants, total) };
}
