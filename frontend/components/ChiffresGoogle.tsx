"use client";

import { useEffect, useState } from "react";
import type { Mesure, StatistiquesGoogle } from "@/lib/server/google/statistiques";

const TUILES: { cle: Mesure; nom: string }[] = [
  { cle: "appels", nom: "Appels depuis la fiche" },
  { cle: "itineraires", nom: "Itinéraires demandés" },
  { cle: "site", nom: "Clics vers votre site" },
  { cle: "vues", nom: "Fois où on a vu la fiche" },
];

const jour = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-CH", { day: "numeric", month: "long" });
const nombre = (n: number) => n.toLocaleString("fr-CH");

function ecart({ total, avant }: { total: number; avant: number }): string {
  if (total === avant) return "Comme les 28 jours d'avant";
  return `${nombre(Math.abs(total - avant))} de ${total > avant ? "plus" : "moins"} qu'avant`;
}

/** Ce que la fiche a rapporté, lu chez Google à l'ouverture de l'écran. */
export default function ChiffresGoogle({ profileId }: { profileId: string }) {
  const [etat, setEtat] = useState<StatistiquesGoogle | "attente" | "rien" | { erreur: string }>(
    "attente",
  );

  useEffect(() => {
    const arret = new AbortController();
    fetch(`/api/fiche/google?ficheId=${profileId}`, { signal: arret.signal })
      .then(async (r) => {
        const d = (await r.json()) as { statistiques?: StatistiquesGoogle | null; error?: string };
        setEtat(r.ok ? (d.statistiques ?? "rien") : { erreur: d.error ?? "Chiffres indisponibles." });
      })
      .catch(() => {
        if (!arret.signal.aborted) setEtat({ erreur: "Pas de connexion. Réessayez." });
      });
    return () => arret.abort();
  }, [profileId]);

  const mesures = typeof etat === "object" && "mesures" in etat ? etat : null;
  return (
    <>
      <div className="section-label">Ce que votre fiche vous rapporte</div>
      {mesures ? (
        <div>
          <dl className="stat-row">
            {TUILES.map(({ cle, nom }) => (
              <div key={cle} className="stat-tile gg-tuile">
                <dt>{nom}</dt>
                <dd className="num">{nombre(mesures.mesures[cle].total)}</dd>
                <dd className="gg-ecart">{ecart(mesures.mesures[cle])}</dd>
              </div>
            ))}
          </dl>
          <p className="as-aide gg-source">
            Du {jour(mesures.du)} au {jour(mesures.au)}, comparé aux 28 jours d&apos;avant. Source :
            Google.
          </p>
        </div>
      ) : (
        <div className="card">
          <p className="as-aide" role="status">
            {etat === "attente" && "Lecture de vos chiffres chez Google…"}
            {etat === "rien" && "Google n'a encore rien compté pour votre fiche."}
            {typeof etat === "object" && "erreur" in etat && etat.erreur}
          </p>
        </div>
      )}
    </>
  );
}
