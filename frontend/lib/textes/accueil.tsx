import type { ReactNode } from "react";
import { geoGrid } from "@/lib/data";
import { THEMES } from "@/lib/diagnostic";
import type { Langue } from "@/lib/langue";
import { TRADES } from "@/lib/trades";

interface TextesAccueil {
  mots: readonly string[];
  h1: ReactNode;
  sousTitre: ReactNode;
  essai: string;
  voirTarifs: string;
  rassurer: string[];
  probleme: { etiquette: string; titre: ReactNode; texte: string };
  douleurs: { t: string; d: string }[];
  grille: {
    exemple: string;
    recherche: ReactNode;
    legende: [string, string, string];
    note: (visibles: number, total: number) => string;
  };
  audit: { titre: string; texte: string; bouton: string };
  metiers: string[];
  metiersNote: string;
  fonctions: { etiquette: string; titre: string; liste: { t: string; d: string }[] };
  telephone: { etiquette: string; titre: string; texte: string };
  calcul: { etiquette: string; titre: string; texte: string };
  commencer: { titre: string; texte: string; bouton: string };
  tarifs: { etiquette: string; titre: string; textes: [string, string] };
  questions: { etiquette: string; titre: string; liste: { q: string; a: string }[] };
  fin: { titre: ReactNode; texte: string; rassurer: string };
}

const METIERS = TRADES.filter((t) => t.value !== "autre");

const fr: TextesAccueil = {
  mots: THEMES,
  h1: (
    <>
      Nous vous aidons à améliorer{" "}
      <span className="lp-accent">votre visibilité sur Google&nbsp;Maps</span>.
    </>
  ),
  sousTitre: (
    <>
      Le <strong>référencement local</strong>, ou <strong>SEO local</strong>, pour tous les métiers
      qui dépendent de leur place sur <strong>Google&nbsp;Maps</strong>. Récoltez vos avis et suivez
      votre position chaque semaine, pendant que vous travaillez.
    </>
  ),
  essai: "Activer mon essai gratuit de 14 jours",
  voirTarifs: "Voir les tarifs",
  rassurer: ["Formule Basique, sans carte bancaire", "Résiliable en un clic"],
  probleme: {
    etiquette: "Le problème",
    titre: (
      <>
        Vous êtes le meilleur sur le terrain.
        <br />
        Encore faut-il qu&apos;on vous trouve.
      </>
    ),
    texte:
      "Sortez votre téléphone, cherchez votre métier dans votre ville. Comptez combien d'entreprises apparaissent avant de devoir appuyer sur « Plus de résultats ». Google n'en montre que trois.",
  },
  douleurs: [
    {
      t: "Pas le temps ?",
      d: "Vous êtes avec vos clients toute la journée. Demander un avis à chaque client passe après tout le reste — et souvent, ça ne passe jamais.",
    },
    {
      t: "Trop peu d'avis ?",
      d: "Vos clients sont contents, mais n'y pensent pas une fois rentrés. Entre deux entreprises, on appelle celle dont les avis sont récents.",
    },
    {
      t: "Introuvable à deux rues ?",
      d: "On peut être premier devant sa porte et absent dans la commune voisine. Sans le mesurer, personne ne le sait.",
    },
  ],
  grille: {
    exemple: "Exemple",
    recherche: <>«&nbsp;{geoGrid.keyword}&nbsp;»</>,
    legende: [
      "Top 3 : on vous appelle",
      "4 à 10 : on ne vous voit pas",
      "Au-delà : vous n'existez pas",
    ],
    note: (visibles, total) =>
      `${visibles} points sur ${total} dans le top 3. Les autres sont autant d'appels qui partent chez un concurrent.`,
  },
  audit: {
    titre: "Vous voulez voir votre propre carte ?",
    texte: "Audit gratuit, sans compte : votre position sur Google, et ce que l'IA dit de vous.",
    bouton: "Faire mon audit",
  },
  metiers: METIERS.map((t) => t.court),
  metiersNote: "Pensé pour tous les métiers qu'on cherche près de chez soi, depuis un téléphone.",
  fonctions: {
    etiquette: "Ce que fait MapArtisans",
    titre: "SEO local et Google\u00a0Maps : ce que nous faisons pour vous.",
    liste: [
      {
        t: "La demande d'avis automatique",
        d: "Vous notez les clients servis dans la journée. Deux heures plus tard, chacun reçoit un SMS avec le lien direct vers votre fiche Google. Tous le reçoivent, contents ou non : c'est la règle de Google, et elle protège votre fiche.",
      },
      {
        t: "Une réponse à chaque avis",
        d: "Un avis arrive, bon ou mauvais. Vous recevez la réponse par e-mail, écrite pour votre métier. Vous dites OK, nous la publions. Rien ne part sans vous.",
      },
      {
        t: "L'assistant virtuel",
        d: "Il répond à vos clients jour et nuit, sur votre site ou par un simple lien. Il retient ce que vous lui apprenez, note les demandes de rendez-vous et vous prévient par SMS.",
      },
      {
        t: "La Geo-Grid, sans jargon",
        d: "Votre visibilité quartier par quartier, relevée chaque semaine. Un point vert, ambre ou rouge par zone : vous voyez d'un coup d'œil où l'on ne vous trouve pas.",
      },
      {
        t: "Le rapport SMS hebdomadaire",
        d: "Pas de tableau de bord à consulter. Un SMS par semaine : votre position, et ce qui a changé depuis la semaine d'avant.",
      },
      {
        t: "Le QR code de collecte d'avis",
        d: "Au comptoir, sur vos factures, sur votre véhicule. Le client scanne, il arrive sur votre formulaire d'avis Google. Présenté à tout le monde, sans tri : c'est la seule méthode que Google autorise, et celle qui ne met jamais votre fiche en danger.",
      },
    ],
  },
  telephone: {
    etiquette: "Bientôt",
    titre: "Un assistant répond à votre téléphone",
    texte:
      "Vous êtes en plein travail ? Il répond, note le rendez-vous et vous alerte par SMS. Prévu dans la formule Professionnel.",
  },
  calcul: {
    etiquette: "Est-ce rentable pour vous ?",
    titre: "Faites le calcul avec vos propres chiffres.",
    texte:
      "Pas de moyenne inventée : indiquez ce que vous facturez réellement, on vous dit à partir de quand l'abonnement est remboursé.",
  },
  commencer: {
    titre: "Deux minutes suffisent pour commencer",
    texte: "Quatorze jours d'essai avec Basique, sans carte bancaire.",
    bouton: "Essayer",
  },
  tarifs: {
    etiquette: "Tarifs",
    titre: "Au mois ou à l'année. Résiliable en un clic.",
    textes: [
      "Nous faisons ce que Google recommande pour faire monter votre fiche Google vers les premiers résultats, et vous voyez votre position chaque semaine.",
      "Quatorze jours d'essai gratuit avec Basique, sans carte bancaire. Payer l'année d'avance coûte 10 % de moins. Tarifs en francs suisses.",
    ],
  },
  questions: {
    etiquette: "Vous vous demandez",
    titre: "Les questions qu'on nous pose",
    liste: [
      {
        q: "Est-ce conforme aux règles de Google ?",
        a: "Oui. Nous n'utilisons que les services officiels de Google, et jamais votre mot de passe. La demande d'avis part à tous vos clients, sans tri selon leur satisfaction : c'est ce que Google exige.",
      },
      {
        q: "Faites-vous le SEO de mon site internet ?",
        a: "Nous faisons le SEO local, aussi appelé référencement local : votre fiche Google, vos avis et votre position sur Maps. Nous ne modifions pas votre site internet et nous n'écrivons pas d'articles.",
      },
      {
        q: "Puis-je annuler à tout moment ?",
        a: "Oui, en un clic depuis vos réglages. Sans frais de sortie. L'abonnement reste actif jusqu'à la fin du mois ou de l'année déjà payés.",
      },
      {
        q: "Combien de temps avant de voir un résultat ?",
        a: "Personne ne peut vous garantir une date : l'algorithme de Google n'appartient qu'à Google. Ce sur quoi nous nous engageons, c'est le travail fait : vos demandes d'avis envoyées, votre position mesurée chaque semaine.",
      },
      {
        q: "Je n'y connais rien en informatique.",
        a: "C'est prévu pour ça. Vous donnez le nom de votre entreprise et votre ville, et nous retrouvons votre fiche. Ensuite, un SMS par semaine vous dit où vous en êtes. Si vous voulez regarder de plus près, l'application tient sur votre téléphone et se lit en trente secondes.",
      },
      {
        q: "Et si j'arrête ?",
        a: "Votre fiche Google reste la vôtre, avec tous ses avis. Les demandes d'avis et les relevés s'arrêtent, rien n'est supprimé.",
      },
    ],
  },
  fin: {
    titre: (
      <>
        Pendant que vous lisez ceci,
        <br />
        quelqu&apos;un cherche votre métier près de chez vous.
      </>
    ),
    texte: "La seule question, c'est de savoir s'il vous trouve.",
    rassurer: "Formule Basique, sans carte bancaire",
  },
};

/**
 * « Sign-up in French for now » : l'inscription, l'espace client, les SMS et les
 * e-mails sont encore en français. Le dire ici évite de perdre la personne au
 * premier formulaire. À retirer le jour où ils seront traduits.
 */
const en: TextesAccueil = {
  mots: ["Local search", "Local SEO", "Google Maps", "AI visibility"],
  h1: (
    <>
      We help you improve <span className="lp-accent">your visibility on Google&nbsp;Maps</span>.
    </>
  ),
  sousTitre: (
    <>
      <strong>Local SEO</strong>, also called <strong>local search</strong>, for every trade that
      depends on its place on <strong>Google&nbsp;Maps</strong>. Collect reviews and track your
      position every week, while you work.
    </>
  ),
  essai: "Start my 14-day free trial",
  voirTarifs: "See prices",
  rassurer: ["Basic plan, no credit card", "Cancel in one click", "Sign-up in French for now"],
  probleme: {
    etiquette: "The problem",
    titre: (
      <>
        You are the best at what you do.
        <br />
        But can people find you?
      </>
    ),
    texte:
      "Take out your phone and search for your trade in your town. Count how many businesses appear before you have to tap “More results”. Google shows only three.",
  },
  douleurs: [
    {
      t: "No time?",
      d: "You are with your customers all day. Asking each one for a review comes after everything else, and often it never happens.",
    },
    {
      t: "Too few reviews?",
      d: "Your customers are happy, but they forget once they are home. Between two businesses, people call the one with recent reviews.",
    },
    {
      t: "Invisible two streets away?",
      d: "You can be first at your own door and missing in the next town. Unless you measure it, you never know.",
    },
  ],
  grille: {
    exemple: "Example",
    recherche: "“Plumber Lyon 3”",
    legende: [
      "Top 3: people call you",
      "4 to 10: people don't see you",
      "Beyond: you don't exist",
    ],
    note: (visibles, total) =>
      `${visibles} points out of ${total} are in the top\u00a03. The others are calls that go to a competitor.`,
  },
  audit: {
    titre: "Want to see your own map?",
    texte: "Free audit, no account: your position on Google, and what AI says about you.",
    bouton: "Get my audit",
  },
  metiers: METIERS.map((t) => t.anglais),
  metiersNote: "Made for every trade people look for nearby, from a phone.",
  fonctions: {
    etiquette: "What MapArtisans does",
    titre: "Local SEO and Google\u00a0Maps: what we do for you.",
    liste: [
      {
        t: "Automatic review requests",
        d: "You note the customers you served today. Two hours later, each one gets a text message with a direct link to your Google profile. Everyone gets it, happy or not: that is Google's rule, and it protects your profile.",
      },
      {
        t: "A reply to every review",
        d: "A review comes in, good or bad. You receive the reply by email, written for your trade. You say OK, we publish it. Nothing goes out without you.",
      },
      {
        t: "The virtual assistant",
        d: "It answers your customers day and night, on your website or through a simple link. It remembers what you teach it, notes appointment requests and alerts you by text message.",
      },
      {
        t: "The Geo-Grid, in plain words",
        d: "Your visibility area by area, measured every week. One green, amber or red dot per area: you see at a glance where people can't find you.",
      },
      {
        t: "The weekly text message",
        d: "No dashboard to check. One text message a week: your position, and what has changed since the week before.",
      },
      {
        t: "The review QR code",
        d: "On your counter, your invoices, your vehicle. The customer scans it and lands on your Google review form. Shown to everyone, with no filtering: it is the only method Google allows, and the one that never puts your profile at risk.",
      },
    ],
  },
  telephone: {
    etiquette: "Coming soon",
    titre: "An assistant answers your phone",
    texte:
      "In the middle of a job? It answers, notes the appointment and alerts you by text message. Planned for the Professional plan.",
  },
  calcul: {
    etiquette: "Is it worth it for you?",
    titre: "Do the maths with your own figures.",
    texte:
      "No made-up averages: enter what you really charge, and we tell you when the subscription pays for itself.",
  },
  commencer: {
    titre: "Two minutes are enough to start",
    texte: "Fourteen-day trial of Basic, no credit card.",
    bouton: "Try it",
  },
  tarifs: {
    etiquette: "Prices",
    titre: "Monthly or yearly. Cancel in one click.",
    textes: [
      "We do what Google recommends to move your Google profile up towards the first results, and you see your position every week.",
      "Fourteen-day free trial of Basic, no credit card. Paying a year in advance costs 10% less. Prices in Swiss francs.",
    ],
  },
  questions: {
    etiquette: "You may be wondering",
    titre: "Questions people ask us",
    liste: [
      {
        q: "Is everything available in English?",
        a: "Not yet. This page and the free audit are in English. Sign-up, your dashboard, our emails and the text messages to you and your customers are in French. Replies are written in the language of each review, and the virtual assistant answers your customers in their own language.",
      },
      {
        q: "Does it follow Google's rules?",
        a: "Yes. We only use Google's official services, and never your password. The review request goes to all your customers, without sorting them by how happy they are: that is what Google requires.",
      },
      {
        q: "Do you do SEO for my website?",
        a: "We do local SEO, also called local search: your Google profile, your reviews and your position on Maps. We don't change your website and we don't write articles.",
      },
      {
        q: "Can I cancel at any time?",
        a: "Yes, in one click from your settings. No exit fee. The subscription stays active until the end of the month or year you have already paid for.",
      },
      {
        q: "How long before I see a result?",
        a: "Nobody can promise you a date: Google's algorithm belongs only to Google. What we commit to is the work done: your review requests sent, your position measured every week.",
      },
      {
        q: "I know nothing about computers.",
        a: "It is made for that. You give us your business name and your town, and we find your profile. Then one text message a week tells you where you stand. If you want a closer look, the app fits on your phone and takes thirty seconds to read.",
      },
      {
        q: "What if I stop?",
        a: "Your Google profile stays yours, with all its reviews. The review requests and measurements stop, and nothing is deleted.",
      },
    ],
  },
  fin: {
    titre: (
      <>
        While you read this,
        <br />
        someone is looking for your trade near&nbsp;you.
      </>
    ),
    texte: "The only question is whether they find you.",
    rassurer: "Basic plan, no credit card. Sign-up in French for now.",
  },
};

export const ACCUEIL: Record<Langue, TextesAccueil> = { fr, en };
