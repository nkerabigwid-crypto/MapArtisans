"use client";

import { useState } from "react";
import type { Langue } from "@/lib/langue";

/**
 * Simulateur de rentabilité.
 *
 * DÉCISION IMPORTANTE — ce simulateur ne prétend PAS prédire un nombre
 * d'appels. La version initialement spécifiée affichait des moyennes du type
 * « le Top 3 génère 45 appels par mois pour un plombier à Genève ». Aucune
 * source publique ne permet d'avancer un tel chiffre par métier et par ville,
 * et un prospect qui demande d'où il sort met fin à la conversation — le même
 * problème que le « 80 % des clics » écarté du script de prospection.
 *
 * Ce simulateur part donc du SEUL chiffre incontestable de la page : celui que
 * l'artisan saisit lui-même. Il ne promet rien, il calcule un seuil de
 * rentabilité. C'est plus honnête, et plus convaincant : on ne discute pas son
 * propre tarif.
 */
interface GainSimulatorProps {
  /** Montant mensuel de l'abonnement, en CHF. */
  planAmount: number;
  langue: Langue;
}

const METIERS = [
  { fr: "Plombier", en: "Plumber", ticket: 280 },
  { fr: "Électricien", en: "Electrician", ticket: 250 },
  { fr: "Chauffagiste", en: "Heating engineer", ticket: 350 },
  { fr: "Serrurier", en: "Locksmith", ticket: 200 },
  { fr: "Taxi", en: "Taxi", ticket: 45 },
  { fr: "Autre métier", en: "Other trade", ticket: 250 },
];

const TEXTES = {
  fr: {
    metier: "Votre métier",
    prix: "Ce que vous facturez, en moyenne, une intervention",
    seuil: (n: number) => `${n} ${n === 1 ? "intervention" : "interventions"}`,
    gain: (abo: number, marge: number) =>
      `C'est ce qu'il faut pour couvrir l'abonnement à ${abo} CHF par mois. Au-delà, vous êtes en gain — ${marge > 0 ? `${marge} CHF dès ce seuil` : "dès la suivante"}.`,
    note: "Ce calcul part de votre propre tarif. Nous ne prétendons pas prédire combien d'appels vous obtiendrez : cela dépend de votre zone, de votre concurrence et de l'algorithme de Google, que personne ne contrôle.",
  },
  en: {
    metier: "Your trade",
    prix: "What you charge, on average, for one job",
    seuil: (n: number) => `${n} ${n === 1 ? "job" : "jobs"}`,
    gain: (abo: number, marge: number) =>
      `That is what it takes to cover the subscription at ${abo} CHF per month. Beyond that, you are ahead: ${marge > 0 ? `${marge} CHF from that point` : "from the next one"}.`,
    note: "This calculation uses your own price. We don't claim to predict how many calls you will get: that depends on your area, your competitors and Google's algorithm, which nobody controls.",
  },
};

export default function GainSimulator({ planAmount, langue }: GainSimulatorProps) {
  const t = TEXTES[langue];
  const [metier, setMetier] = useState(METIERS[0]);
  const [ticket, setTicket] = useState(METIERS[0].ticket);

  // Nombre d'interventions nécessaires pour couvrir l'abonnement.
  const seuil = Math.max(1, Math.ceil(planAmount / Math.max(ticket, 1)));
  const marge = ticket * seuil - planAmount;

  return (
    <div className="card sim">
      <div className="sim-row">
        <label className="sim-field">
          <span className="sim-label">{t.metier}</span>
          <select
            className="field-control"
            value={metier[langue]}
            onChange={(e) => {
              const m = METIERS.find((x) => x[langue] === e.target.value) ?? METIERS[0];
              setMetier(m);
              setTicket(m.ticket);
            }}
          >
            {METIERS.map((m) => (
              <option key={m.fr} value={m[langue]}>
                {m[langue]}
              </option>
            ))}
          </select>
        </label>

        <label className="sim-field">
          <span className="sim-label">{t.prix}</span>
          <div className="sim-input-wrap">
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={100000}
              className="field-control"
              value={ticket}
              onChange={(e) => setTicket(Math.max(1, Number(e.target.value) || 1))}
            />
            <span className="sim-unit">CHF</span>
          </div>
        </label>
      </div>

      <div className="sim-result" role="status">
        <div className="sim-result-n">{t.seuil(seuil)}</div>
        <p className="sim-result-d">{t.gain(planAmount, marge)}</p>
        <p className="sim-note">{t.note}</p>
      </div>
    </div>
  );
}
