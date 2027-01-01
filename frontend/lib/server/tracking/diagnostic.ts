// PAS de `import "server-only"` : même raison que les autres modules de ce dossier.
import type { CompanyRecord, GoogleProfileRecord, Repo } from "@/lib/server/repo";
import { motsClesMax } from "@/lib/data";
import { etablirDiagnostic, sansAccents, type Diagnostic } from "@/lib/diagnostic";
import { resolveTradeOrDefault } from "@/lib/trades";
import { lireConcurrents, lireFichePublique, lireNom, type DepsPlaces } from "./fichePublique";
import { interrogerPoint } from "./places";
import { suiviDesPositions } from "./suivi";

/** Une grille a neuf premiers au plus, presque toujours deux ou trois. */
const NOMS_MAX = 10;

/**
 * L'autre façon de chercher ce métier. `null` si le client la suit déjà, ou si
 * son métier n'est pas dans la liste.
 */
export function rechercheConseillee(
  tradeType: string,
  ville: string | null,
  motsCles: string[],
): { motCle: string; mot: string } | null {
  const metier = resolveTradeOrDefault(tradeType);
  const v = ville?.trim();
  if (metier.value === "autre" || !v) return null;
  const mot = metier.recherche ?? metier.court.toLowerCase();
  const motCle = `${mot} ${v}`.toLowerCase();
  return motsCles.some((m) => sansAccents(m) === sansAccents(motCle)) ? null : { motCle, mot };
}

/** Une donnée secondaire qui manque ne doit pas emporter tout le rapport. */
async function sinon<T>(promesse: Promise<T>, repli: T): Promise<T> {
  return promesse.catch((erreur) => {
    console.error("[diagnostic] donnée Google manquante :", erreur);
    return repli;
  });
}

export async function diagnostiquer(
  repo: Repo,
  fiche: GoogleProfileRecord & { placeId: string },
  entreprise: CompanyRecord,
  deps: DepsPlaces & { maintenant?: Date } = {},
): Promise<Diagnostic> {
  const suivi = await suiviDesPositions(repo, fiche.id, entreprise.planId);
  const conseil = rechercheConseillee(
    entreprise.tradeType,
    fiche.city,
    suivi.map((s) => s.motCle),
  );
  const principal = suivi[0]?.motCle ?? conseil?.motCle ?? null;
  const { latitude: lat, longitude: lng, placeId } = fiche;
  const ou =
    lat === null || lng === null
      ? null
      : { lat, lng, pays: entreprise.country, placeIdArtisan: placeId };

  const [publique, concurrents, point] = await Promise.all([
    lireFichePublique(placeId, deps),
    ou && principal ? sinon(lireConcurrents({ ...ou, motCle: principal }, deps), []) : [],
    ou && conseil ? sinon(interrogerPoint({ ...ou, motCle: conseil.motCle }, deps), null) : null,
  ]);

  const noms: Record<string, string> = Object.fromEntries(
    concurrents.map((c) => [c.placeId, c.nom]),
  );
  const premiers = new Set(
    suivi.flatMap((s) => s.releve?.points.map((p) => p.top_competitor_place_id) ?? []),
  );
  if (point) premiers.add(point.topConcurrentPlaceId);
  const inconnus = [...premiers].filter((id): id is string => id !== null && !noms[id]);
  await Promise.all(
    inconnus.slice(0, NOMS_MAX).map(async (id) => {
      const nom = await sinon(lireNom(id, deps), null);
      if (nom) noms[id] = nom;
    }),
  );

  return etablirDiagnostic({
    fiche: { ...publique, nom: publique.nom || fiche.businessName },
    concurrents,
    suivi,
    motsClesMax: motsClesMax(entreprise.planId),
    recherche:
      conseil && point
        ? {
            ...conseil,
            position: point.position,
            premier: point.topConcurrentPlaceId ? (noms[point.topConcurrentPlaceId] ?? null) : null,
          }
        : null,
    noms,
    le: deps.maintenant ?? new Date(),
  });
}
