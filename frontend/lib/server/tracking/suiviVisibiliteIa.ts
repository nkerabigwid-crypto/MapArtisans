// PAS de `import "server-only"` : importé par workers/, voir queue/connection.ts.
import type { Repo } from "@/lib/server/repo";
import { PLANS, visibiliteIaIncluse, type EtatVisibiliteIa } from "@/lib/data";
import type { MesureIa } from "@/lib/diagnostic";
import { resolveTradeOrDefault } from "@/lib/trades";
import { FUSEAU } from "@/lib/server/queue/planification";
import { formesDuNom, interrogerIa, nettoyerSaisie, type PoserQuestion } from "./visibiliteIa";

/**
 * « Visibilité IA » : l'IA cite-t-elle l'entreprise, mois après mois ?
 *
 * Les trois questions de l'audit, reposées chaque semaine. Une fois par mois
 * serait moins cher et ne voudrait rien dire : à la même question, l'IA change de
 * réponse d'un passage à l'autre (essai du 30.12.2026). On montre donc le TOTAL
 * du mois, douze à quinze questions, soit environ 0.50 USD par client.
 */
const JOUR_MS = 24 * 3600 * 1000;
const ENTRE_DEUX_RELEVES_MS = 7 * JOUR_MS;
/** Après une panne. Les questions déjà posées ont été payées : pas toutes les cinq minutes. */
const RELANCE_MS = JOUR_MS;
/** Un relevé dure jusqu'à une minute, et les avis attendent derrière. */
const FICHES_PAR_PASSAGE = 2;

const FORMULES = PLANS.filter((p) => visibiliteIaIncluse(p.id)).map((p) => p.id);

/**
 * Le métier, comme le dirait un client.
 *
 * « Autre » ne se demande pas à une IA : on reprend alors le mot-clé choisi par
 * l'entreprise, sans sa ville. Vide si elle n'en suit aucun.
 */
export function metierPourIa(tradeType: string, motCle: string | null, ville: string): string {
  const metier = resolveTradeOrDefault(tradeType);
  if (metier.value !== "autre") return nettoyerSaisie(metier.label);
  const mots = nettoyerSaisie(ville).toLowerCase().split(" ");
  return nettoyerSaisie(motCle ?? "")
    .split(" ")
    .filter((m) => !mots.includes(m.toLowerCase()))
    .join(" ");
}

async function metierDeLaFiche(repo: Repo, profileId: string, tradeType: string, ville: string) {
  const direct = metierPourIa(tradeType, null, ville);
  if (direct) return direct;
  const [principal] = await repo.listerMotsClesSuivis(profileId);
  return metierPourIa(tradeType, principal?.motCle ?? null, ville);
}

export async function releverVisibiliteIa(
  repo: Repo,
  deps: { poser?: PoserQuestion; maintenant?: Date } = {},
): Promise<{ releves: number; echecs: number }> {
  const le = deps.maintenant ?? new Date();
  const fiches = await repo.prendreFichesVisibiliteIa({
    planIds: FORMULES,
    maintenant: le,
    relance: new Date(le.getTime() + RELANCE_MS),
    limite: FICHES_PAR_PASSAGE,
  });

  let releves = 0;
  let echecs = 0;
  for (const f of fiches) {
    try {
      const metier = await metierDeLaFiche(repo, f.googleProfileId, f.tradeType, f.ville);
      const formes = metier ? formesDuNom(f.nom, metier, f.ville) : [];
      // Rien de mesurable : aucune question payée. L'écran du client dit pourquoi,
      // et la relance d'un jour suffit à voir qu'il a corrigé.
      if (formes.length === 0) continue;

      const reponses = await interrogerIa({ metier, ville: f.ville, pays: f.pays, formes }, deps.poser);
      await repo.enregistrerVisibiliteIa({
        googleProfileId: f.googleProfileId,
        reponses: reponses.map((r) => ({ question: r.question, citee: r.cite })),
        le,
        prochaine: new Date(le.getTime() + ENTRE_DEUX_RELEVES_MS),
      });
      releves += 1;
    } catch (erreur) {
      echecs += 1;
      console.error(`[planificateur] visibilité IA de ${f.googleProfileId} en échec :`, erreur);
    }
  }
  return { releves, echecs };
}

/** « 2027-01 », au fuseau du client : un relevé du 1er à minuit n'est pas du mois d'avant. */
function moisDe(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSEAU, year: "numeric", month: "2-digit" })
    .format(d)
    .slice(0, 7);
}

/** Ce que le client voit. `null` si sa formule ne comprend pas ce suivi. */
export async function etatVisibiliteIa(
  repo: Repo,
  fiche: { id: string; businessName: string; city: string | null },
  entreprise: { planId?: string | null; tradeType: string },
  maintenant = new Date(),
): Promise<EtatVisibiliteIa | null> {
  return visibiliteIaIncluse(entreprise.planId ?? "") ? lireMesures(repo, fiche, entreprise, maintenant) : null;
}

type FicheIa = { id: string; businessName: string; city: string | null };

/** Pour le rapport : le total du dernier mois mesuré, ou ce qui manque pour l'avoir. */
export async function mesurePourRapport(
  repo: Repo,
  fiche: FicheIa,
  entreprise: { planId?: string | null; tradeType: string },
  maintenant = new Date(),
): Promise<MesureIa | null> {
  const etat = await lireMesures(repo, fiche, entreprise, maintenant);
  if (etat.mois[0]) return etat.mois[0];
  if (etat.empechement) return null;
  return visibiliteIaIncluse(entreprise.planId ?? "") ? "attendue" : "possible";
}

/**
 * La première mesure d'une formule qui ne comprend pas ce suivi. Une seule par
 * fiche : `permis` n'est consulté qu'au moment de payer la question.
 */
export async function mesurerUneFois(
  repo: Repo,
  fiche: FicheIa,
  entreprise: { planId?: string | null; tradeType: string; country: string },
  permis: () => Promise<boolean>,
  deps: { poser?: PoserQuestion; maintenant?: Date } = {},
): Promise<"fait" | "plafond" | "impossible"> {
  const le = deps.maintenant ?? new Date();
  const etat = await mesurePourRapport(repo, fiche, entreprise, le);
  if (etat !== null && typeof etat === "object") return "fait";
  if (etat !== "possible") return "impossible";
  if (!(await permis())) return "plafond";

  const ville = fiche.city!.trim();
  const metier = await metierDeLaFiche(repo, fiche.id, entreprise.tradeType, ville);
  const reponses = await interrogerIa(
    { metier, ville, pays: entreprise.country, formes: formesDuNom(fiche.businessName, metier, ville) },
    deps.poser,
  );
  await repo.enregistrerVisibiliteIa({
    googleProfileId: fiche.id,
    reponses: reponses.map((r) => ({ question: r.question, citee: r.cite })),
    le,
    prochaine: new Date(le.getTime() + ENTRE_DEUX_RELEVES_MS),
  });
  return "fait";
}

async function lireMesures(
  repo: Repo,
  fiche: FicheIa,
  entreprise: { tradeType: string },
  maintenant: Date,
): Promise<EtatVisibiliteIa> {
  const ville = fiche.city?.trim() ?? "";
  const metier = ville ? await metierDeLaFiche(repo, fiche.id, entreprise.tradeType, ville) : "";
  const empechement = !ville
    ? "ville"
    : !metier
      ? "metier"
      : formesDuNom(fiche.businessName, metier, ville).length === 0
        ? "nom"
        : null;

  const lignes = await repo.listerVisibiliteIa(
    fiche.id,
    new Date(maintenant.getTime() - 366 * JOUR_MS),
  );
  const parMois = new Map<string, { citations: number; total: number }>();
  for (const l of lignes) {
    const m = parMois.get(moisDe(l.le)) ?? { citations: 0, total: 0 };
    m.total += 1;
    if (l.citee) m.citations += 1;
    parMois.set(moisDe(l.le), m);
  }

  const dernier = lignes[0]?.le.getTime();
  return {
    empechement,
    dernierLe: lignes[0]?.le.toISOString() ?? null,
    dernieres: lignes
      .filter((l) => l.le.getTime() === dernier)
      .map(({ question, citee }) => ({ question, citee })),
    mois: [...parMois].map(([mois, m]) => ({ mois, ...m })).slice(0, 12),
  };
}
