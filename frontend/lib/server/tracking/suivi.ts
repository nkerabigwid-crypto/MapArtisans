// PAS de `import "server-only"` : voir queue/connection.ts.
import type { Repo } from "@/lib/server/repo";
import type { GeoPoint, SuiviMotCle } from "@/lib/data";

/**
 * Ce que les relevés ont mesuré, prêt à afficher.
 *
 * L'accueil montrait jusqu'ici une grille d'exemple — un plombier lyonnais —
 * même à un artisan dont la fiche était rattachée et mesurée.
 */
const JOUR_MS = 24 * 3600 * 1000;

/** Basique voit d'où il vient (le relevé d'avant) ; Essentiel et plus, un an. */
function profondeur(planId: string): { jours: number; releves: number } {
  return planId === "basique" ? { jours: 31, releves: 2 } : { jours: 366, releves: 53 };
}

/** Le JSON de la base n'est pas cru sur parole : un point illisible est écarté. */
function lirePoints(brut: unknown): GeoPoint[] {
  if (!Array.isArray(brut)) return [];
  return brut.flatMap((p) => {
    if (!p || typeof p !== "object" || typeof p.label !== "string") return [];
    return [
      {
        label: p.label,
        area: typeof p.area === "string" ? p.area : p.label,
        latitude: Number(p.lat ?? 0),
        longitude: Number(p.lng ?? 0),
        position: typeof p.position === "number" ? p.position : null,
        top_competitor_place_id:
          typeof p.topCompetitorPlaceId === "string" ? p.topCompetitorPlaceId : null,
      },
    ];
  });
}

export async function suiviDesPositions(
  repo: Repo,
  profileId: string,
  planId: string,
  maintenant = new Date(),
): Promise<SuiviMotCle[]> {
  const { jours, releves: max } = profondeur(planId);
  const [motsCles, releves] = await Promise.all([
    repo.listerMotsClesSuivis(profileId),
    repo.listerReleves(profileId, new Date(maintenant.getTime() - jours * JOUR_MS)),
  ]);

  return motsCles.map(({ motCle }) => {
    const siens = releves
      .filter((r) => r.motCle === motCle)
      .map((r) => ({ le: r.le.toISOString(), points: lirePoints(r.points) }))
      .filter((r) => r.points.length > 0)
      .slice(0, max);
    return {
      motCle,
      releve: siens[0] ?? null,
      historique: siens.map(({ le, points }) => {
        const positions = points.flatMap((p) => (p.position === null ? [] : [p.position]));
        return {
          le,
          total: points.length,
          visibles: positions.filter((p) => p <= 3).length,
          meilleure: positions.length ? Math.min(...positions) : null,
        };
      }),
    };
  });
}
