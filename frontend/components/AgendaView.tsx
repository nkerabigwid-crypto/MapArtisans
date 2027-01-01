"use client";

import { useState } from "react";
import AjoutRendezVous from "./AjoutRendezVous";
import Bandeau, { Etapes, OffreProfessionnel } from "./Bandeau";
import { AgendaIcon } from "./icons";

export interface RendezVous {
  id: string;
  clientName: string;
  clientPhone: string;
  requestedAt: string;
  details: string | null;
  status: "confirmed" | "honored" | "canceled";
}

interface AgendaViewProps {
  rendezVous: RendezVous[];
  /** Fiche pour laquelle ajouter un rendez-vous. `null` : ajout indisponible. */
  profileId: string | null;
  /** L'agenda est inclus dans Professionnel. */
  inclus: boolean;
  /** L'assistant du site peut-il remplir cet écran ? */
  assistant: boolean;
  onAjoute: () => void;
  /** Renvoie ce qu'il advient de la demande d'avis, ou `null`. */
  onStatut: (id: string, statut: "honored" | "canceled") => Promise<string | null>;
}

const ETAPES = [
  { titre: "Vous notez le rendez-vous", texte: "Le nom, le mobile, le jour et l'heure." },
  { titre: "Vous touchez «\u00a0Client servi\u00a0»", texte: "Une fois le travail terminé." },
  {
    titre: "La demande d'avis part toute seule",
    texte: "Par SMS, entre 9\u00a0h et 19\u00a0h, jamais le dimanche.",
  },
];

/**
 * Agenda de l'artisan.
 *
 * CE QUE CET ÉCRAN REMPLACE
 *
 * Les rendez-vous étaient enregistrés en base et jamais relus. L'artisan
 * recevait un SMS et, s'il le perdait, le rendez-vous était perdu avec — soit
 * exactement le bout de papier que l'assistant devait faire disparaître.
 *
 * L'ordre est chronologique et le prochain est en tête : sur un téléphone
 * consulté entre deux interventions, la seule question est « c'est quoi la
 * suite ». Un tri par date de création aurait demandé de chercher.
 */

function quand(iso: string): { jour: string; heure: string; passe: boolean } {
  const d = new Date(iso);
  return {
    jour: d.toLocaleDateString("fr-CH", { weekday: "long", day: "numeric", month: "long" }),
    heure: d.toLocaleTimeString("fr-CH", { hour: "2-digit", minute: "2-digit" }),
    passe: d.getTime() < Date.now(),
  };
}

export default function AgendaView({
  rendezVous,
  profileId,
  inclus,
  assistant,
  onAjoute,
  onStatut,
}: AgendaViewProps) {
  const [enCours, setEnCours] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const aVenir = rendezVous.filter((r) => r.status === "confirmed");
  const traites = rendezVous.filter((r) => r.status !== "confirmed");

  async function agir(id: string, statut: "honored" | "canceled") {
    setEnCours(id);
    try {
      setInfo(await onStatut(id, statut));
    } finally {
      setEnCours(null);
    }
  }

  const ajout = inclus && profileId && (
    <AjoutRendezVous profileId={profileId} onAjoute={onAjoute} />
  );

  if (rendezVous.length === 0) {
    return (
      <section className="view" aria-label="Agenda">
        {inclus ? (
          <Bandeau
            icone={<AgendaIcon />}
            titre="Aucun rendez-vous pour l'instant"
            texte="Notez le premier\u00a0: après la visite, la demande d'avis part toute seule."
          />
        ) : (
          <OffreProfessionnel
            icone={<AgendaIcon />}
            titre="Vos rendez-vous, et les avis qui suivent"
            texte={
              assistant
                ? "Les demandes reçues par votre assistant s'affichent ici. Avec Professionnel, vous y notez aussi vos propres rendez-vous."
                : "Notez vos clients ici. Après la visite, la demande d'avis part toute seule."
            }
          />
        )}
        {ajout}
        {!inclus && (
          <figure className="card pb-exemple">
            <figcaption className="dg-mot">Exemple</figcaption>
            <p className="agenda-jour">Mardi, 14:00</p>
            <p className="pb-message">Marie Dupont</p>
            <ul className="pb-reseaux" aria-label="Ce que vous indiquez ensuite">
              <li>Client servi</li>
              <li>Annulé</li>
            </ul>
          </figure>
        )}
        <Etapes etapes={ETAPES} />
      </section>
    );
  }

  const prochain = aVenir.find((r) => !quand(r.requestedAt).passe);
  const aTraiter = aVenir.filter((r) => quand(r.requestedAt).passe).length;

  return (
    <section className="view" aria-label="Agenda">
      <Bandeau
        icone={<AgendaIcon />}
        titre={
          aVenir.length === 0
            ? "Aucun rendez-vous à venir"
            : `${aVenir.length} rendez-vous ${aTraiter > 0 ? "en cours" : "à venir"}`
        }
        texte={
          aTraiter > 0
            ? `${aTraiter === 1 ? "Une visite est passée" : `${aTraiter} visites sont passées`}\u00a0: touchez «\u00a0Client servi\u00a0» ou «\u00a0Annulé\u00a0».`
            : prochain
              ? `Le prochain\u00a0: ${prochain.clientName}, ${quand(prochain.requestedAt).jour} à ${quand(prochain.requestedAt).heure}.`
              : "Le prochain que vous notez s'affiche ici."
        }
      />

      {ajout}

      {info && (
        <p className="da-succes" role="status">
          {info}
        </p>
      )}

      {aVenir.length > 0 && (
        <ul className="agenda-liste">
          {aVenir.map((r) => {
            const t = quand(r.requestedAt);
            return (
              <li key={r.id} className={`agenda-item${t.passe ? " agenda-item--passe" : ""}`}>
                <div className="agenda-quand">
                  <span className="agenda-jour">{t.jour}</span>
                  <span className="agenda-heure">{t.heure}</span>
                </div>
                <div className="agenda-qui">
                  <span className="agenda-nom">{r.clientName}</span>
                  {/* Le numéro est un lien d'appel : sur un chantier, on ne
                      recopie pas un numéro à la main. */}
                  <a className="agenda-tel" href={`tel:${r.clientPhone}`}>
                    {r.clientPhone}
                  </a>
                </div>
                {r.details ? <p className="agenda-details">{r.details}</p> : null}
                <div className="agenda-actions">
                  <button
                    type="button"
                    className="agenda-btn agenda-btn--ok"
                    disabled={enCours === r.id}
                    onClick={() => void agir(r.id, "honored")}
                  >
                    Client servi
                  </button>
                  <button
                    type="button"
                    className="agenda-btn"
                    disabled={enCours === r.id}
                    onClick={() => void agir(r.id, "canceled")}
                  >
                    Annulé
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {traites.length > 0 && (
        <>
          <h3 className="section-label">Traités</h3>
          <ul className="agenda-liste agenda-liste--traites">
            {traites.map((r) => {
              const t = quand(r.requestedAt);
              return (
                <li key={r.id} className="agenda-item agenda-item--traite">
                  <span className="agenda-jour">
                    {t.jour} · {t.heure}
                  </span>
                  <span className="agenda-nom">{r.clientName}</span>
                  <span className="agenda-statut">
                    {r.status === "honored" ? "Fait" : "Annulé"}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
