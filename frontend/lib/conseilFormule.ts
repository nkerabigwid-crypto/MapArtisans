import type { PlanId } from "@/lib/data";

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

/**
 * La formule que l'audit conseille, et pourquoi.
 *
 * Jamais Professionnel d'office : son apport est de gérer la fiche et les réseaux
 * à la place du client, et un relevé de position ne dit rien de ce besoin. Le
 * conseiller sur une mauvaise position vendrait le plus cher pour une raison
 * fausse.
 */
export function conseillerFormule(visibles: number, total: number): { id: PlanId; pourquoi: string } {
  const manquants = total - visibles;
  if (manquants <= 2) {
    return {
      id: "basique",
      pourquoi:
        `Vous êtes déjà bien placé dans ${visibles} secteurs sur ${total}. L'essentiel est de ` +
        "continuer à recevoir des avis et de surveiller cette position chaque semaine.",
    };
  }
  return {
    id: "essentiel",
    pourquoi:
      `${manquants} secteurs sur ${total} vous échappent. Suivre cinq recherches au lieu d'une ` +
      "montre où l'on vous trouve et où l'on ne vous trouve pas, et le QR code aide à " +
      "recevoir plus d'avis.",
  };
}
