import type { ReactNode } from "react";
import type { PlanId } from "@/lib/data";
import type { Langue } from "@/lib/langue";
import { QUOTA_PAR_JOUR, QuotaAuditDepasse } from "@/lib/server/tracking/audit";
import { EtablissementIntrouvable } from "@/lib/server/tracking/resoudre";

type Statut = "top1" | "top3" | "warn" | "bad";

interface TextesAudit {
  formulaire: {
    etiquette: string;
    titre: string;
    texte: string;
    nom: string;
    ville: string;
    villeExemple: string;
    metier: string;
    metierExemple: string;
    bouton: string;
    mention: string;
  };
  erreurs: { introuvable: (recherche: string) => string; quota: string; panne: string };
  dateDe: string;
  etiquette: string;
  releveDu: (date: string) => string;
  sur100: string;
  note: (visibles: number, total: number) => string;
  troisFiches: (visibles: number, total: number) => string;
  calcul: string;
  detail: {
    titre: string;
    texte: (motCle: string) => string;
    colonnes: [string, string, string];
    introuvable: string;
    source: string;
    statuts: Record<Statut, string>;
    zone: (zone: string) => string;
  };
  sens: {
    titre: string;
    /** « 1 area », « 2 areas » : le nombre est affiché juste au-dessus. */
    visibles: [(n: number) => string, string];
    masques: [(n: number) => string, string];
    absents: [(n: number) => string, string];
    meilleure: (rang: string) => ReactNode;
  };
  ia: {
    titre: string;
    attente: string;
    resultat: (citations: number, total: number) => ReactNode;
    colonnes: [string, string];
    oui: string;
    non: string;
    mention: string;
    nomGenerique: string;
    nonMesure: string;
  };
  formule: {
    titre: string;
    conseillee: string;
    parMois: string;
    pourQui: Record<PlanId, string>;
    mention: string;
  };
  essai: { titre: string; texte: string; bouton: string; imprime: string };
  pdf: string;
  edite: string;
  genereLe: (date: string) => string;
}

const fr: TextesAudit = {
  formulaire: {
    etiquette: "Audit SEO local et Google Maps",
    titre: "Où vous trouve-t-on, quartier par quartier ?",
    texte:
      "Gratuit, sans compte. Votre position mesurée en direct sur Google, puis trois questions posées à l'IA.",
    nom: "Nom de votre entreprise",
    ville: "Ville",
    villeExemple: "Genève",
    metier: "Votre métier",
    metierExemple: "plombier",
    bouton: "Voir ma position",
    mention:
      "Seul Google décide du classement : personne ne peut vous garantir une place. Ce relevé mesure votre position aujourd'hui.",
  },
  erreurs: {
    introuvable: (r) => new EtablissementIntrouvable(r).message,
    quota: new QuotaAuditDepasse().message,
    panne: "Le relevé n'a pas abouti. Réessayez dans un moment.",
  },
  dateDe: "fr-CH",
  etiquette: "Audit de visibilité Google Maps",
  releveDu: (date) => `Relevé du ${date}.`,
  sur100: "sur 100",
  note: (visibles, total) =>
    `Votre note de visibilité : ${visibles} secteurs sur ${total} dans le top 3.`,
  troisFiches: (visibles, total) =>
    `Google n'affiche que trois fiches avant qu'un utilisateur doive appuyer sur « Plus de résultats ». Sur les ${total} points relevés autour de votre adresse, vous y êtes ${visibles} fois.`,
  calcul:
    "Calcul de la note : 100 points par secteur où vous êtes 1er, 80 si vous êtes 2e ou 3e, 40 de la 4e à la 10e place, 0 au-delà. La note est la moyenne.",
  detail: {
    titre: "Relevé point par point",
    texte: (motCle) =>
      `Mot-clé analysé : « ${motCle} ». Chaque ligne correspond à une recherche effectuée depuis un endroit précis de votre zone d'intervention.`,
    colonnes: ["Secteur", "Position", "Situation"],
    introuvable: "introuvable",
    source: "Données Google Maps",
    statuts: {
      top1: "1re position",
      top3: "Visible dans le top 3",
      warn: "Première page, mais hors du pack",
      bad: "Hors radar",
    },
    zone: (z) => z,
  },
  sens: {
    titre: "Ce que cela signifie",
    visibles: [
      () => "secteurs où l'on vous trouve",
      "Vous êtes dans le pack affiché par défaut. C'est là que naissent les appels.",
    ],
    masques: [
      () => "secteurs où vous êtes 4e à 10e",
      "Vous existez, mais hors du pack. C'est la zone où un gain de quelques places change tout. Le travail y est le plus rentable.",
    ],
    absents: [
      () => "secteurs où vous êtes absent",
      "Au-delà de la 10e position, personne ne descend. Ces recherches sont perdues aujourd'hui.",
    ],
    meilleure: (rang) => (
      <>
        Votre meilleure position relevée est la <b>{rang}</b>. C&apos;est la preuve que votre fiche
        est capable de ressortir. Le travail consiste à obtenir la même place dans les autres
        secteurs.
      </>
    ),
  },
  ia: {
    titre: "Et l'IA, parle-t-elle de vous ?",
    attente: "Nous posons trois questions à l'IA. Réponse dans une trentaine de secondes…",
    resultat: (citations, total) => (
      <>
        Citée{" "}
        <b>
          {citations} fois sur {total}
        </b>
        . Nous avons posé ces questions à l&apos;IA d&apos;OpenAI, l&apos;éditeur de ChatGPT, comme
        le ferait un client.
      </>
    ),
    colonnes: ["Question posée", "Êtes-vous cité ?"],
    oui: "oui",
    non: "non",
    mention:
      "L'IA ne répond pas deux fois la même chose : ce test donne une tendance, pas un classement. Avec la formule Essentiel, nous reposons ces questions chaque semaine et vous voyez le total du mois.",
    nomGenerique:
      "Non mesuré : le nom de votre entreprise ne contient que votre métier et votre ville. Impossible de savoir si l'IA parle de vous ou du métier en général.",
    nonMesure:
      "Non mesuré aujourd'hui. Relancez l'audit demain : le reste de cette page est à jour.",
  },
  formule: {
    titre: "La formule que nous vous conseillons",
    conseillee: "conseillée pour vous",
    parMois: "CHF / mois",
    /** Ce que chaque formule change, en une phrase lisible à l'impression. */
    pourQui: {
      basique:
        "Votre fiche Google créée ou mise à jour au départ. Vos clients servis reçoivent la demande d'avis tout seuls, et chaque avis reçoit sa réponse après votre OK. Une recherche suivie, un SMS chaque semaine.",
      essentiel:
        "Tout Basique, plus un assistant virtuel qui répond à vos clients, cinq recherches suivies, un an d'historique, le QR code, et l'IA interrogée chaque semaine pour voir si elle vous cite.",
      professionnel:
        "Tout Essentiel, plus votre fiche Google et vos réseaux sociaux gérés par nous toute l'année, et l'agenda en ligne.",
    },
    mention:
      "Seul Google décide du classement : aucune formule ne garantit une place. Nous agissons sur ce qui dépend de vous, les avis et une fiche vivante, et nous mesurons le résultat chaque semaine.",
  },
  essai: {
    titre: "Essayez Basique pendant 14 jours",
    texte:
      "Le compte se crée en deux minutes, sans carte bancaire. Votre fiche se retrouve par son nom et sa ville.",
    bouton: "Créer mon compte MapArtisans",
    imprime: "Pour démarrer : mapartisans.com/onboarding",
  },
  pdf: "Pour garder cet audit en PDF : imprimez la page, puis choisissez « Enregistrer au format PDF ».",
  edite: "Édité en Suisse",
  genereLe: (date) => `Audit généré le ${date}`,
};

const ZONES: Record<string, string> = {
  "Nord-ouest": "North-west",
  Nord: "North",
  "Nord-est": "North-east",
  Ouest: "West",
  Centre: "Centre",
  Est: "East",
  "Sud-ouest": "South-west",
  Sud: "South",
  "Sud-est": "South-east",
};

const areas = (n: number) => (n === 1 ? "area" : "areas");

const en: TextesAudit = {
  formulaire: {
    etiquette: "Local SEO and Google Maps audit",
    titre: "Where do people find you, area by area?",
    texte:
      "Free, no account. Your position measured live on Google, then three questions put to AI.",
    nom: "Your business name",
    ville: "Town",
    villeExemple: "Geneva",
    metier: "Your trade",
    metierExemple: "plumber",
    bouton: "See my position",
    mention:
      "Only Google decides the ranking: nobody can guarantee you a place. This audit measures your position today.",
  },
  erreurs: {
    introuvable: (r) =>
      `We found no business for “${r}”. Check the spelling of the name and the town, and that the profile is published on Google.`,
    quota: `You have already requested ${QUOTA_PAR_JOUR} audits today. Come back tomorrow, or write to us for a full analysis.`,
    panne: "The audit did not go through. Please try again in a moment.",
  },
  dateDe: "en-GB",
  etiquette: "Google Maps visibility audit",
  releveDu: (date) => `Measured on ${date}.`,
  sur100: "out of 100",
  note: (visibles, total) =>
    `Your visibility score: in the top\u00a03 in ${visibles} of ${total} areas.`,
  troisFiches: (visibles, total) =>
    `Google shows only three profiles before people have to tap “More results”. Out of the ${total} points measured around your address, you are there ${visibles === 1 ? "once" : `${visibles} times`}.`,
  calcul:
    "How the score works: 100 points for each area where you are 1st, 80 if you are 2nd or 3rd, 40 from 4th to 10th place, 0 beyond that. The score is the average.",
  detail: {
    titre: "Point by point",
    texte: (motCle) =>
      `Keyword analysed: “${motCle}”. Each line is a search made from a precise spot in your area.`,
    colonnes: ["Area", "Position", "Status"],
    introuvable: "not found",
    source: "Google Maps data",
    statuts: {
      top1: "1st position",
      top3: "Visible in the top\u00a03",
      warn: "First page, but outside the top\u00a03",
      bad: "Out of sight",
    },
    zone: (z) => ZONES[z] ?? z,
  },
  sens: {
    titre: "What this means",
    visibles: [
      (n) => `${areas(n)} where people find you`,
      "You are among the three profiles shown by default. That is where the calls come from.",
    ],
    masques: [
      (n) => `${areas(n)} where you are 4th to 10th`,
      "You are there, but outside the top\u00a03. Here, moving up a few places changes everything. This is where the work pays off most.",
    ],
    absents: [
      (n) => `${areas(n)} where you are missing`,
      "Beyond 10th place, nobody scrolls that far. Those searches are lost today.",
    ],
    meilleure: (rang) => (
      <>
        Your best measured position is <b>{rang}</b>. It proves that your profile can show up. The
        work is to reach the same place in the other areas.
      </>
    ),
  },
  ia: {
    titre: "Does AI mention you?",
    attente: "We are putting three questions to AI. The answer takes about thirty seconds…",
    resultat: (citations, total) => (
      <>
        Mentioned{" "}
        <b>
          {citations} out of {total} times
        </b>
        . We put these questions to the AI made by OpenAI, the publisher of ChatGPT, as a customer
        would.
      </>
    ),
    colonnes: ["Question asked", "Are you mentioned?"],
    oui: "yes",
    non: "no",
    // Le suivi de chaque semaine pose ses questions en français : le dire.
    mention:
      "AI never gives the same answer twice: this test shows a trend, not a ranking. With the Essential plan, we ask these questions every week, in French, and you see the total for the month.",
    nomGenerique:
      "Not measured: your business name contains only your trade and your town. We can't tell whether AI is talking about you or about the trade in general.",
    nonMesure:
      "Not measured today. Run the audit again tomorrow: the rest of this page is up to date.",
  },
  formule: {
    titre: "The plan we recommend for you",
    conseillee: "recommended for you",
    parMois: "CHF / month",
    pourQui: {
      basique:
        "Your Google profile created or updated at the start. The customers you served get the review request automatically, and every review gets its reply once you say OK. One search tracked, one text message a week.",
      essentiel:
        "Everything in Basic, plus a virtual assistant that answers your customers, five searches tracked, one year of history, the QR code, and AI questioned every week to see whether it mentions you.",
      professionnel:
        "Everything in Essential, plus your Google profile and social media managed by us all year, and the online calendar.",
    },
    mention:
      "Only Google decides the ranking: no plan guarantees a place. We work on what depends on you, your reviews and an active profile, and we measure the result every week.",
  },
  essai: {
    titre: "Try Basic for 14 days",
    texte:
      "You create your account in two minutes, with no credit card. We find your profile from its name and town. The sign-up form is in French for now.",
    bouton: "Create my MapArtisans account",
    imprime: "To get started: mapartisans.com/onboarding",
  },
  pdf: "To keep this audit as a PDF: print the page, then choose “Save as PDF”.",
  edite: "Published in Switzerland",
  genereLe: (date) => `Audit created on ${date}`,
};

export const AUDIT: Record<Langue, TextesAudit> = { fr, en };
