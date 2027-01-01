"use client";

import { useState } from "react";
import Link from "next/link";
import { Accordion } from "@base-ui/react/accordion";
import Bandeau from "@/components/Bandeau";
import EspaceClient from "@/components/EspaceClient";
import { CardIcon } from "@/components/icons";
import { ChoixPeriode, PrixFormule } from "@/components/PrixFormule";
import { insecables } from "@/lib/format";
import {
  PLANS,
  decouperFonctions,
  formatPrix,
  prixCentimes,
  type Periode,
  type PlanId,
} from "@/lib/data";

/**
 * Questions posées au moment de payer.
 *
 * Elles répondent aux trois hésitations réelles — la devise, la sortie, ce que
 * devient la fiche — et non à des questions inventées pour remplir la page.
 */
const FAQ = [
  {
    q: "Pourquoi une facturation en francs suisses ?",
    a: "MapArtisans est édité en Suisse et facture dans sa devise, quel que soit votre pays. Si vous payez avec une carte en euros, votre banque applique son taux de change du jour — le montant prélevé peut donc varier légèrement d'un mois à l'autre.",
  },
  {
    q: "Puis-je résilier quand je veux ?",
    a: "Oui, depuis vos réglages, en un clic. L'abonnement reste actif jusqu'à la fin du mois ou de l'année déjà payés, sans frais de sortie.",
  },
  {
    q: "Que devient ma fiche si j'arrête ?",
    a: "Elle reste la vôtre, avec tous ses avis. Les demandes d'avis et les relevés s'arrêtent, rien n'est supprimé.",
  },
  {
    q: "Y a-t-il un engagement ?",
    a: "Au mois, aucun : la facturation s'arrête le mois où vous résiliez. À l'année, vous payez douze mois d'avance avec 10 % de réduction. L'année commencée n'est pas remboursée.",
  },
  {
    q: "Et si un paiement ne passe pas ?",
    a: "Vous recevez un e-mail et vous avez sept jours pour régler par carte. Ensuite, tous nos services s'arrêtent. Ils reprennent dès que le paiement est passé.",
  },
];

interface ChoixFormuleProps {
  planActuel: PlanId;
  periodeActuelle: Periode;
  /** Choisie sur la page d'accueil avant l'inscription. */
  periodeDepart: Periode;
  statut: "incomplete" | "trialing" | "active" | "past_due" | "canceled";
  /** `false` tant que Stripe n'est pas configuré. */
  paiementOuvert: boolean;
  /** Jours gratuits qui restent, pour Basique seulement. */
  joursOfferts: number;
}

/**
 * Choix de la formule et départ vers Stripe.
 *
 * DEUX DÉFAUTS CORRIGÉS ICI
 *
 * 1. Le bouton ne faisait RIEN. `handleSubscribe` était un talon avec un
 *    commentaire « à remplacer » : il affichait « Redirection vers Stripe… »
 *    et s'arrêtait là. La route /api/paiement/checkout existait pourtant,
 *    testée, et n'était appelée par personne.
 *
 * 2. « Formule actuelle » s'affichait pendant l'ESSAI. `plan_id` vaut
 *    « basique » dès l'inscription — c'est le tarif de référence, pas une
 *    souscription. Un client en essai voyait donc sa formule d'entrée grisée
 *    comme s'il l'avait déjà achetée, et ne pouvait plus la choisir.
 */

/** Un palier n'est « le vôtre » que si un paiement le porte. */
function estSouscrit(statut: ChoixFormuleProps["statut"]): boolean {
  return statut === "active" || statut === "past_due";
}

export default function ChoixFormule({
  planActuel,
  periodeActuelle,
  periodeDepart,
  statut,
  paiementOuvert,
  joursOfferts,
}: ChoixFormuleProps) {
  const [periode, setPeriode] = useState<Periode>(periodeDepart);
  const [enCours, setEnCours] = useState<PlanId | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const souscrit = estSouscrit(statut);

  /**
   * Lien de secours quand le règlement en ligne n'est pas encore ouvert.
   *
   * Un bouton grisé laisse le client sans issue. Celui-ci ouvre un message
   * pré-rempli : il peut souscrire tout de suite, par un autre canal, et
   * l'exploitant sait exactement quelle formule est demandée.
   */
  function lienDeSecours(plan: (typeof PLANS)[number]): string {
    const sujet = encodeURIComponent(`Souscription formule ${plan.name}`);
    const corps = encodeURIComponent(
      `Bonjour,\n\nJe souhaite souscrire la formule ${plan.name} ` +
        `(${formatPrix(prixCentimes(plan, periode))} CHF par ${periode}).\n\nMerci de me faire parvenir la marche à suivre.\n`,
    );
    return `mailto:contact@mapartisans.com?subject=${sujet}&body=${corps}`;
  }

  async function choisir(planId: PlanId) {
    setErreur(null);
    setEnCours(planId);
    try {
      const reponse = await fetch("/api/paiement/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId, periode }),
      });
      const data = await reponse.json().catch(() => ({}));
      if (!reponse.ok || !data.url) {
        // Le message du serveur est affiché tel quel : il nomme la cause.
        setErreur(data.error ?? "Le paiement n'a pas pu démarrer. Réessayez.");
        setEnCours(null);
        return;
      }
      // `assign` et non `replace` : le retour arrière doit ramener ici si le
      // client renonce sur la page Stripe.
      window.location.assign(data.url);
    } catch {
      setErreur("Le paiement n'a pas pu démarrer. Vérifiez votre connexion.");
      setEnCours(null);
    }
  }

  return (
    <div className="app ob-app tarifs-app">
      <main className="ob-main">
        <Bandeau
          page
          icone={<CardIcon />}
          titre="Votre abonnement"
          texte="Trois formules, au mois ou à l'année. Tarifs en francs suisses, quel que soit votre pays."
        />

        {joursOfferts > 0 && (
          <p className="ob-lede">
            L&apos;essai gratuit concerne Basique. Essentiel et Professionnel se paient dès
            aujourd&apos;hui.
          </p>
        )}

        {souscrit && (
          <p className="ob-lede">
            Vous changez de formule&nbsp;? La nouvelle est payée aujourd&apos;hui, et ce qui reste
            de l&apos;ancienne est déduit. Si ce reste dépasse le nouveau prix, il est déduit de vos
            prochains paiements.
          </p>
        )}

        {!paiementOuvert && (
          /*
           * Le règlement en ligne n'est pas encore ouvert — mais on ne grise
           * PLUS les boutons pour autant. Un bouton grisé laisse le client sans
           * issue ; celui-ci ouvre un message pré-rempli, et la souscription
           * reste possible. On explique simplement ce qui va se passer.
           */
          <div className="vide-attente" role="status">
            <p className="vide-attente-titre">Souscription par message</p>
            <p className="vide-attente-texte">
              Le règlement par carte s&apos;ouvre dans quelques jours. D&apos;ici
              là, votre demande nous parvient par e-mail et nous vous rappelons.
              Votre période d&apos;essai continue normalement.
            </p>
          </div>
        )}

        {erreur && (
          <p className="ob-erreur" role="alert">
            {erreur}
          </p>
        )}

        <ChoixPeriode periode={periode} onChange={setPeriode} />

        <div className="plans">
          {PLANS.map((plan) => {
            // « Votre formule » suppose un paiement : pendant l'essai, aucune
            // formule n'est encore la sienne.
            const memeFormule = souscrit && plan.id === planActuel;
            const actuelle = memeFormule && periode === periodeActuelle;
            const { titre, restantes, aVenir } = decouperFonctions(plan.features);
            return (
              <div
                key={plan.id}
                className={`card plan-card${plan.recommended ? " featured" : ""}`}
              >
                {actuelle && <div className="plan-current">Votre formule actuelle</div>}
                {!actuelle && plan.recommended && (
                  <div className="plan-badge">Recommandé</div>
                )}

                <h2 className="plan-name">{plan.name}</h2>
                <p className="plan-audience">{plan.audience}</p>
                {/* Le prix passe SOUS la phrase d'audience, comme dans toute
                    grille tarifaire lisible : on sait d'abord à qui la
                    formule s'adresse, on regarde ensuite ce qu'elle coûte. */}
                <PrixFormule plan={plan} periode={periode} className="plan-price" />
                {plan.id === "basique" && joursOfferts > 0 && (
                  <p className="plan-essai">
                    {joursOfferts === 1 ? "Encore 1 jour gratuit" : `${joursOfferts} jours gratuits`}
                  </p>
                )}
                {plan.highlight && (
                  <p className="plan-highlight">{insecables(plan.highlight)}</p>
                )}

                <p className="plan-list-titre">{titre}</p>
                <ul className="plan-list">
                  {restantes.map((item) => (
                    <li key={item}>{insecables(item)}</li>
                  ))}
                </ul>
                {aVenir.map((item) => (
                  <p key={item} className="plan-bientot">
                    {insecables(item)}
                  </p>
                ))}

                {/* UN SEUL LIBELLÉ POUR LES TROIS.
                    « Choisir Basique », « Choisir Essentiel »… obligeait à
                    relire le nom déjà écrit deux fois au-dessus. Un appel à
                    l'action identique se compare d'un coup d'œil : seuls le
                    prix et le contenu distinguent les cartes. */}
                {actuelle ? (
                  <button className="btn plan-cta secondary" disabled>
                    Formule actuelle
                  </button>
                ) : paiementOuvert ? (
                  <button
                    className={`btn plan-cta${plan.recommended ? "" : " secondary"}`}
                    onClick={() => void choisir(plan.id)}
                    disabled={enCours !== null}
                  >
                    {enCours === plan.id
                      ? "Redirection vers Stripe…"
                      : memeFormule
                        ? periode === "an"
                          ? "Passer à l'année"
                          : "Passer au mois"
                        : "Souscrire"}
                  </button>
                ) : (
                  <a
                    className={`btn plan-cta${plan.recommended ? "" : " secondary"}`}
                    href={lienDeSecours(plan)}
                  >
                    Souscrire
                  </a>
                )}
              </div>
            );
          })}
        </div>

        {souscrit && (
          <div className="plan-gerer">
            <EspaceClient>Ma carte, mes paiements, résilier</EspaceClient>
          </div>
        )}

        <p className="plan-secure">
          Le paiement est traité par Stripe. Vos coordonnées bancaires ne passent
          jamais par MapArtisans.
        </p>

        <h2 className="plan-faq-title">Questions fréquentes</h2>
        <Accordion.Root className="faq">
          {FAQ.map(({ q, a }) => (
            <Accordion.Item key={q} className="faq-item">
              <Accordion.Header>
                <Accordion.Trigger className="faq-trigger">
                  <span>{insecables(q)}</span>
                  <span className="faq-mark" aria-hidden="true">
                    ＋
                  </span>
                </Accordion.Trigger>
              </Accordion.Header>
              <Accordion.Panel className="faq-panel">
                <div className="faq-body">{insecables(a)}</div>
              </Accordion.Panel>
            </Accordion.Item>
          ))}
        </Accordion.Root>

        {/* SORTIE DE PAGE.
            Un lien souligné en petit, au bout d'une longue page de tarifs, se
            confond avec le pied de page. C'est pourtant la seule issue pour
            quelqu'un qui vient regarder les formules et repart sans acheter —
            la majorité des visites. Une cible pleine largeur, avec une flèche,
            se voit après trois écrans de défilement. */}
        <Link href="/tableau-de-bord" className="plan-back">
          <span className="plan-back-fleche" aria-hidden="true">
            ←
          </span>
          Retour au tableau de bord
        </Link>
      </main>
    </div>
  );
}
