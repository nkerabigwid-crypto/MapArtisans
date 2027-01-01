// PAS de `import "server-only"` : même raison que les autres modules de ce dossier.
import type { CompanyRecord, GoogleProfileRecord, Repo } from "@/lib/server/repo";
import { motsClesMax } from "@/lib/data";
import { etablirDiagnostic, sansAccents, type Diagnostic } from "@/lib/diagnostic";
import type { Suite } from "@/lib/programme";
import { resolveTradeOrDefault } from "@/lib/trades";
import { lireConcurrents, lireFichePublique, lireNom, verifierSite, type DepsPlaces } from "./fichePublique";
import { interrogerPoint } from "./places";
import { suiviDesPositions } from "./suivi";
import { mesurePourRapport } from "./suiviVisibiliteIa";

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

/** Où en est le client : ce qu'il a coché, et ce que sa formule nous confie. */
async function suiteDuProgramme(
  repo: Repo,
  fiche: GoogleProfileRecord,
  entreprise: CompanyRecord,
  maintenant: Date,
): Promise<Suite> {
  const [cochees, preparation, demandesSemaine] = await Promise.all([
    repo.tachesFaites(fiche.id),
    repo.getPreparationFiche(entreprise.id),
    repo.compterDemandesAvis(fiche.id, new Date(maintenant.getTime() - 7 * 86_400_000)),
  ]);
  const abonne = entreprise.subscriptionStatus === "active" || entreprise.subscriptionStatus === "past_due";
  const faites: Record<string, string> = {};
  // Description et services font partie de la fiche que nous avons rendue.
  if (preparation?.preteLe) {
    faites.description = faites.services = preparation.preteLe.toISOString();
  }
  for (const t of cochees) faites[t.tache] = t.faiteLe.toISOString();
  return {
    depuis: fiche.creeLe ?? maintenant,
    faites,
    nousFaisons: abonne && preparation !== null && !preparation.preteLe,
    enEssai: !abonne,
    gestionnaire: Boolean(fiche.gestionnaireDepuis),
    publications: abonne && entreprise.planId === "professionnel",
    demandesSemaine,
  };
}

export async function diagnostiquer(
  repo: Repo,
  fiche: GoogleProfileRecord & { placeId: string },
  entreprise: CompanyRecord,
  deps: DepsPlaces & { maintenant?: Date } = {},
): Promise<Diagnostic> {
  const le = deps.maintenant ?? new Date();
  const [suivi, suite, ia] = await Promise.all([
    suiviDesPositions(repo, fiche.id, entreprise.planId),
    suiteDuProgramme(repo, fiche, entreprise, le),
    mesurePourRapport(repo, fiche, entreprise, le),
  ]);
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

  const [{ adresseSite, numeros, ...publique }, concurrents, point] = await Promise.all([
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
  const [site] = await Promise.all([
    verifierSite(adresseSite, numeros, deps.lirePage),
    ...inconnus.slice(0, NOMS_MAX).map(async (id) => {
      const nom = await sinon(lireNom(id, deps), null);
      if (nom) noms[id] = nom;
    }),
  ]);

  return etablirDiagnostic({
    fiche: { ...publique, nom: publique.nom || fiche.businessName },
    site,
    ia,
    compte: {
      planId: entreprise.planId,
      abonne: !suite.enEssai,
      essaiFin: suite.enEssai ? (entreprise.trialEndsAt?.toISOString() ?? null) : null,
    },
    entreprise: entreprise.companyName,
    ville: fiche.city,
    surRecherche: principal,
    suite,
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
    le,
  });
}
