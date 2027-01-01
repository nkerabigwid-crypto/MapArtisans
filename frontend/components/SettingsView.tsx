"use client";

import Bandeau from "@/components/Bandeau";
import Deconnexion from "@/components/Deconnexion";
import EspaceClient from "@/components/EspaceClient";
import EtatPreparation, { type Preparation } from "@/components/EtatPreparation";
import { GearIcon } from "@/components/icons";
import { useState } from "react";
import Link from "next/link";
import type { Company, GoogleProfile, CompetitorFlag, EtatAssistant } from "@/lib/data";
import { REASON_LABEL, formatPlanLabel, libelleStatutAbonnement } from "@/lib/data";

interface SettingsViewProps {
  company: Company;
  googleProfile: GoogleProfile;
  /** Fiche rattachée, `null` avant. */
  profileId: string | null;
  avisAutomatique: boolean;
  /** Peut-il connecter son compte Google ? */
  googleDisponible: boolean;
  onDeconnecte: () => void;
  assistant: EtatAssistant;
  /** La fiche que nous préparons. `null` tant qu'aucun mois n'est payé. */
  preparation: Preparation;
  onOuvrirAssistant: () => void;
  flags: CompetitorFlag[];
}

/** « Avis lus le 2 janvier à 14:05. » Vide avant la première lecture. */
function luLe(iso: string | null): string {
  if (!iso) return "";
  const le = new Date(iso).toLocaleString("fr-CH", {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Zurich",
  });
  return ` Avis lus le ${le}.`;
}

export default function SettingsView({
  company,
  googleProfile,
  profileId,
  avisAutomatique,
  googleDisponible,
  onDeconnecte,
  assistant,
  preparation,
  onOuvrirAssistant,
  flags,
}: SettingsViewProps) {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [auto, setAuto] = useState(avisAutomatique);
  const [erreur, setErreur] = useState<string | null>(null);

  async function basculer(actif: boolean) {
    setErreur(null);
    setAuto(actif);
    const r = await fetch("/api/avis/automatique", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ profileId, actif }),
    }).catch(() => null);
    if (r?.ok) return;
    // Remis comme avant : un interrupteur qui ment sur ce qui part tout seul
    // serait pire qu'un interrupteur qui refuse.
    setAuto(!actif);
    setErreur("Le réglage n'a pas été enregistré. Réessayez.");
  }

  return (
    <section className="view" aria-label="Réglages">
      <Bandeau
        icone={<GearIcon />}
        titre="Vos réglages"
        texte="Votre fiche Google, votre assistant et votre abonnement."
      />
      <div className="section-label">Fiche Google</div>
      <div className="card">
        <div className="settings-row">
          <div>
            <div className="row-title">
              {profileId ? googleProfile.business_name : "Pas encore retrouvée"}
            </div>
            <div className="row-sub">
              {!profileId
                ? "Retrouvez votre fiche dans l'accueil."
                : googleProfile.google_coupe
                  ? "Google ne nous laisse plus lire votre fiche. Reconnectez votre compte."
                  : googleProfile.google_connected
                    ? `Compte Google connecté.${luLe(googleProfile.google_lus_le)}`
                    : googleDisponible
                      ? "Connectez votre compte Google\u00a0: vos avis, vos appels et vos itinéraires arrivent ici."
                      : "Position, QR code et demandes d'avis actifs. La connexion à votre compte Google arrive bientôt."}
            </div>
          </div>
          {profileId && googleDisponible && (!googleProfile.google_connected || googleProfile.google_coupe) && (
            <a className="btn secondary" href="/api/auth/google">
              {googleProfile.google_coupe ? "Reconnecter" : "Connecter"}
            </a>
          )}
        </div>
        {profileId && googleProfile.google_connected && (
          <Deconnexion profileId={profileId} onFait={onDeconnecte} />
        )}
        {profileId && (
          <div className="settings-row">
            <div>
              <div className="row-title">Demande d&apos;avis automatique</div>
              <div className="row-sub">
                Vous touchez « Client servi » dans l&apos;agenda, votre client reçoit la
                demande par SMS deux heures plus tard. Le réglage vaut pour tous vos clients.
              </div>
              {erreur && (
                <p className="ob-erreur" role="alert">
                  {erreur}
                </p>
              )}
            </div>
            <label className="toggle">
              <input
                type="checkbox"
                aria-label="Demande d'avis automatique"
                checked={auto}
                onChange={(e) => void basculer(e.target.checked)}
              />
              <span className="track" />
            </label>
          </div>
        )}
      </div>

      <div className="section-label">Assistant virtuel</div>
      <div className="card">
        <div className="settings-row">
          <div>
            <div className="row-title">
              {!assistant.inclus
                ? "Inclus à partir d'Essentiel"
                : assistant.actif
                  ? "Il répond à vos clients"
                  : "Il est éteint"}
            </div>
            <div className="row-sub">
              {assistant.questionsOuvertes > 0
                ? `${assistant.questionsOuvertes} question${assistant.questionsOuvertes > 1 ? "s" : ""} sans réponse`
                : "Il répond aux questions de vos clients, jour et nuit, avec vos réponses."}
            </div>
          </div>
          {assistant.inclus && profileId ? (
            <button type="button" className="btn secondary" onClick={onOuvrirAssistant}>
              Régler
            </button>
          ) : (
            !assistant.inclus && (
              <Link href="/abonnement" className="btn secondary">
                Voir
              </Link>
            )
          )}
        </div>
      </div>

      {(preparation || company.plan_id !== "professionnel") && (
        <>
          <div className="section-label">Votre fiche, préparée par nous</div>
          <div className="card">
            <EtatPreparation preparation={preparation} />
          </div>
        </>
      )}

      {company.plan_id === "professionnel" && (
        <>
          <div className="section-label">Votre fiche et vos réseaux, gérés par nous</div>
          <div className="card">
            <div className="settings-row">
              <div>
                <div className="row-title">Google, Facebook, Instagram</div>
                <div className="row-sub">
                  Nous créons ce qui manque et publions chaque semaine, après votre accord. Vous
                  restez propriétaire. Ne nous donnez jamais un mot de passe : vous nous ajoutez
                  comme gestionnaire.
                </div>
              </div>
              <a
                className="btn secondary"
                href={`mailto:contact@mapartisans.com?subject=${encodeURIComponent("Gérer ma fiche et mes réseaux")}`}
              >
                Commencer
              </a>
            </div>
          </div>
        </>
      )}

      <div className="section-label">Abonnement</div>
      <div className="card">
        <div className="settings-row">
          <div>
            <div className="row-title">{formatPlanLabel(company)}</div>
            <div className="row-sub">
              {libelleStatutAbonnement(company.subscription_status)}
            </div>
          </div>
          <Link href="/abonnement" className="btn secondary">
            Changer
          </Link>
        </div>
        {(company.subscription_status === "active" ||
          company.subscription_status === "past_due") && (
          <EspaceClient>Ma carte, mes paiements, résilier</EspaceClient>
        )}
      </div>

      {/* Rien ne détecte encore ces fiches : « 0 détectée » laisserait croire
          qu'une recherche a eu lieu. */}
      {flags.length > 0 && (
        <>
          <div className="section-label">Avancé</div>
          <div className="card">
            <button
              className="advanced-toggle"
              aria-expanded={advancedOpen}
              onClick={() => setAdvancedOpen((v) => !v)}
            >
              <div>
                <div className="row-title">Fiches concurrentes suspectes</div>
                <div className="row-sub">{flags.length} détectée{flags.length > 1 ? "s" : ""}</div>
              </div>
              <span aria-hidden="true">{advancedOpen ? "▴" : "▾"}</span>
            </button>
            {advancedOpen && (
              <div className="advanced-body">
                {flags.map((flag) => (
                  <div key={flag.id} className="flag-item">
                    <div className="flag-name">{flag.flagged_name}</div>
                    <div className="flag-reason">{REASON_LABEL[flag.reason]}</div>
                    <button
                      className="btn secondary"
                      disabled
                      title="Nécessite le compte de veille MapArtisans côté backend"
                    >
                      Générer le signalement
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
