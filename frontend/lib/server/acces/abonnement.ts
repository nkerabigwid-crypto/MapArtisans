import { NextResponse } from "next/server";
import { accesAutorise, messageBlocage, type EtatAbonnement } from "@/lib/server/essai";

/**
 * La réponse à renvoyer si l'abonnement est arrêté, `null` s'il est en règle.
 *
 * L'écran bloqué ne suffit pas : ces routes répondaient encore à un onglet resté
 * ouvert, et continuaient de rendre à un impayé des services qui nous coûtent.
 */
export function refusSiArrete(etat: EtatAbonnement | null | undefined): NextResponse | null {
  const verdict = etat ? accesAutorise(etat) : null;
  if (verdict?.ok) return null;
  return NextResponse.json(
    { error: messageBlocage(verdict?.motif ?? "jamais-active") },
    { status: 402 },
  );
}
