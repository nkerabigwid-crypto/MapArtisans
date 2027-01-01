import { appelerGoogle, type DepsGoogle } from "./avis";

/**
 * Ce que la fiche a rapporté, compté par Google.
 *
 * Lu à l'ouverture de l'écran et jamais enregistré : Google interdit de garder
 * ces chiffres ou de les recalculer dans notre base.
 */
const MESURES = {
  appels: ["CALL_CLICKS"],
  itineraires: ["BUSINESS_DIRECTION_REQUESTS"],
  site: ["WEBSITE_CLICKS"],
  vues: [
    "BUSINESS_IMPRESSIONS_DESKTOP_MAPS",
    "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
    "BUSINESS_IMPRESSIONS_MOBILE_MAPS",
    "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
  ],
} as const;

export type Mesure = keyof typeof MESURES;
export interface StatistiquesGoogle {
  du: string;
  au: string;
  mesures: Record<Mesure, { total: number; avant: number }>;
}

const PERIODE = 28;
/** Google publie ses chiffres avec quelques jours de retard. */
const RETARD_MAX = 7;
const JOUR_MS = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

interface Serie {
  dailyMetric?: string;
  timeSeries?: {
    datedValues?: { date?: { year?: number; month?: number; day?: number }; value?: string }[];
  };
}

/** Les 28 derniers jours comptés, et les 28 d'avant. `null` si Google n'a rien. */
export function resumer(series: Serie[]): StatistiquesGoogle | null {
  const jours = new Map<string, Map<number, number>>();
  let dernier = 0;
  for (const s of series) {
    const parJour = new Map<number, number>();
    for (const v of s.timeSeries?.datedValues ?? []) {
      // Un jour à zéro arrive sans valeur : impossible à distinguer d'un jour
      // pas encore compté. D'où la fin calée sur le dernier jour non nul.
      const n = Number(v.value ?? 0);
      if (!n || !v.date?.year || !v.date.month || !v.date.day) continue;
      const t = Date.UTC(v.date.year, v.date.month - 1, v.date.day);
      parJour.set(t, n);
      dernier = Math.max(dernier, t);
    }
    if (s.dailyMetric) jours.set(s.dailyMetric, parJour);
  }
  if (!dernier) return null;

  const somme = (noms: readonly string[], fin: number) => {
    let total = 0;
    for (const nom of noms) {
      for (const [t, n] of jours.get(nom) ?? []) {
        if (t <= fin && t > fin - PERIODE * JOUR_MS) total += n;
      }
    }
    return total;
  };
  const mesures = Object.fromEntries(
    Object.entries(MESURES).map(([cle, noms]) => [
      cle,
      { total: somme(noms, dernier), avant: somme(noms, dernier - PERIODE * JOUR_MS) },
    ]),
  ) as StatistiquesGoogle["mesures"];
  return { du: iso(dernier - (PERIODE - 1) * JOUR_MS), au: iso(dernier), mesures };
}

export async function lireStatistiques(
  acces: { jeton: string; locationId: string },
  deps: DepsGoogle & { maintenant?: number } = {},
): Promise<StatistiquesGoogle | null> {
  const fin = (deps.maintenant ?? Date.now()) - JOUR_MS;
  const debut = fin - (PERIODE * 2 + RETARD_MAX) * JOUR_MS;
  const url = new URL(
    `https://businessprofileperformance.googleapis.com/v1/${acces.locationId}:fetchMultiDailyMetricsTimeSeries`,
  );
  for (const m of Object.values(MESURES).flat()) url.searchParams.append("dailyMetrics", m);
  for (const [nom, t] of [["start_date", debut], ["end_date", fin]] as const) {
    const [annee, mois, jour] = iso(t).split("-").map(Number);
    url.searchParams.set(`dailyRange.${nom}.year`, String(annee));
    url.searchParams.set(`dailyRange.${nom}.month`, String(mois));
    url.searchParams.set(`dailyRange.${nom}.day`, String(jour));
  }
  const r = await appelerGoogle(url.toString(), acces.jeton, {}, deps);
  const groupes = Array.isArray(r.multiDailyMetricTimeSeries)
    ? (r.multiDailyMetricTimeSeries as { dailyMetricTimeSeries?: Serie[] }[])
    : [];
  return resumer(groupes.flatMap((g) => g.dailyMetricTimeSeries ?? []));
}
