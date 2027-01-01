import type { SuiviMotCle } from "@/lib/data";
import type { ActionDiagnostic, Controle, Defaut, MesureIa } from "@/lib/diagnostic";

/**
 * Le programme : dans quel ordre corriger la fiche, qui s'en charge, et quand.
 *
 * Demandé par Déo le 1er janvier 2027 : « le programme, étape par étape, de
 * comment il sera mis en application ».
 *
 * CE QUI SE COCHE TOUT SEUL, ET CE QUE LE CLIENT COCHE
 *
 * Une correction que Google affiche est constatée au scan suivant : la laisser
 * cocher permettrait de se croire à jour. Le client ne coche que ce que Google
 * ne nous montre pas.
 *
 * Aucune date n'est promise pour le classement. Les dates d'ici sont celles du
 * travail à faire, et un calcul à deux avis par semaine.
 */

export interface Suite {
  /** Jour où la fiche a été ajoutée : le programme part de là. */
  depuis: Date;
  /** Points cochés par le client → date ISO. */
  faites: Record<string, string>;
  /** Notre formule comprend la mise à jour, et elle reste à faire. */
  nousFaisons: boolean;
  /** Pas encore abonné : la mise à jour commence au premier mois payé. */
  enEssai: boolean;
  /** Le client nous a ajoutés comme gestionnaire : nous publions les réponses. */
  gestionnaire: boolean;
  /** Nous écrivons une publication par semaine (Professionnel). */
  publications: boolean;
  /** Demandes d'avis envoyées ces sept derniers jours. */
  demandesSemaine: number;
}

export interface Tache {
  id: string;
  titre: string;
  qui: "vous" | "nous";
  /** Temps de travail estimé, en minutes. */
  minutes?: number;
  etapes: string[];
  /** `continu` : ça ne se termine pas, donc ça ne se coche pas. */
  etat: "fait" | "a_faire" | "continu";
  /** Seul le client peut le confirmer. */
  cochable: boolean;
  preuve?: string;
  action?: ActionDiagnostic;
}

export interface EtapeProgramme {
  titre: string;
  /** Lequel des quatre mots cette étape fait avancer. */
  mots: string;
  quand: string;
  but: string;
  taches: Tache[];
}

interface Entree {
  controles: Controle[];
  defauts: Defaut[];
  objectif: { manque: number; palier: number; semaines: number } | null;
  suivi: SuiviMotCle[];
  ia: MesureIa | null;
  le: Date;
  suite: Suite;
}

const JOUR = 86_400_000;
export const DEMANDER_IA: ActionDiagnostic = { type: "ia", libelle: "Poser la question à l'IA" };
const OUVRIR: ActionDiagnostic = { type: "fiche", libelle: "Ouvrir ma fiche Google" };
const OUVREZ = "Ouvrez votre fiche avec le compte Google qui la gère.";

/** « 1er janvier », « 8 janvier », à l'heure suisse. */
export function jourFr(d: Date | number): string {
  const texte = new Date(d).toLocaleDateString("fr-CH", {
    day: "numeric",
    month: "long",
    timeZone: "Europe/Zurich",
  });
  return texte.replace(/^1 /, "1er ");
}

/** Le contrôle → ce qu'il faut faire, et le défaut qui dit comment. */
const CORRECTIONS: { id: string; defaut: string; titre: string; minutes: number }[] = [
  { id: "ferme", defaut: "ferme", titre: "Indiquer que vous êtes ouvert", minutes: 5 },
  { id: "nom", defaut: "nom", titre: "Mettre votre vrai nom", minutes: 5 },
  { id: "categorie", defaut: "categorie", titre: "Choisir la bonne catégorie", minutes: 5 },
  { id: "telephone", defaut: "infos", titre: "Ajouter votre téléphone", minutes: 5 },
  { id: "site", defaut: "infos", titre: "Ajouter votre site web", minutes: 5 },
  { id: "horaires", defaut: "infos", titre: "Ajouter vos horaires", minutes: 5 },
  { id: "siteOuvre", defaut: "", titre: "Vérifier que le lien de votre site s'ouvre", minutes: 2 },
  { id: "siteSecurise", defaut: "siteSecurise", titre: "Sécuriser votre site", minutes: 15 },
  { id: "siteTelephone", defaut: "siteTelephone", titre: "Mettre le même téléphone sur votre site", minutes: 10 },
];

/** Le site n'est pas sur Google : nous ne pouvons pas le modifier pour le client. */
const CHEZ_LE_CLIENT = new Set(["siteOuvre", "siteSecurise", "siteTelephone"]);

/** Comment vérifier ce que Google ne nous montre pas. */
const VERIFIER: Record<string, string[]> = {
  nom: [
    "Regardez votre enseigne, vos factures ou votre inscription au registre.",
    "Si la ville n'en fait pas partie, retirez-la du nom : Google peut suspendre une fiche pour cela.",
    "Si c'est votre vrai nom, cochez cette ligne.",
  ],
  categorie: [
    OUVREZ,
    "Touchez « Modifier le profil », puis la catégorie.",
    "Gardez la plus précise pour votre vrai métier, et le moins possible d'autres.",
  ],
  siteOuvre: [
    "Cherchez votre entreprise sur Google Maps, puis touchez « Site Web ».",
    "Si la page ne s'affiche pas, corrigez l'adresse sur votre fiche.",
  ],
};

const COMPLETER: { id: string; titre: string; minutes: number; etapes: string[] }[] = [
  {
    id: "description",
    titre: "Écrire votre description",
    minutes: 15,
    etapes: [
      OUVREZ,
      "Touchez « Modifier le profil », puis la description.",
      "Dites votre métier, vos communes, depuis quand vous travaillez. 750 caractères au plus.",
      "Pas de lien : Google l'interdit. Évitez aussi les prix et les promotions.",
    ],
  },
  {
    id: "services",
    titre: "Lister vos services",
    minutes: 15,
    etapes: [
      OUVREZ,
      "Ouvrez la partie « Services ».",
      "Ajoutez-les un par un, avec les mots de vos clients. Seulement ce que vous faites vraiment.",
    ],
  },
  {
    id: "pratique",
    titre: "Indiquer les moyens de paiement et l'accès",
    minutes: 5,
    etapes: [
      OUVREZ,
      "Touchez « Modifier le profil », puis la partie « Plus ».",
      "Cochez ce qui est vrai chez vous. Google ne propose pas tout à tous les métiers.",
    ],
  },
  {
    id: "fetes",
    titre: "Confirmer vos horaires des jours fériés",
    minutes: 5,
    etapes: [
      OUVREZ,
      "Touchez « Modifier le profil », puis les horaires exceptionnels.",
      "Confirmez les prochains jours fériés, même si vous travaillez comme d'habitude.",
    ],
  },
];

/** Seuls points que le client peut cocher. Le reste se constate chez Google. */
export const POINTS_COCHABLES = new Set([...Object.keys(VERIFIER), ...COMPLETER.map((c) => c.id)]);

function tacheIa(ia: MesureIa | null): Tache[] {
  if (ia === null) return [];
  const commun = { id: "ia", etat: "continu", cochable: false } as const;
  if (ia === "possible") {
    return [
      {
        ...commun,
        titre: "Demander à l'IA si elle vous conseille",
        qui: "vous",
        minutes: 1,
        etapes: ["Touchez le bouton : nous posons trois questions à l'IA, comme un client. La première mesure est offerte."],
        action: DEMANDER_IA,
      },
    ];
  }
  return [
    {
      ...commun,
      titre: "Demander à l'IA si elle vous conseille",
      qui: "nous",
      etapes: ["Chaque semaine avec Essentiel et Professionnel. Avec Basique, une seule fois."],
      preuve: ia === "attendue" ? "Le premier résultat arrive" : `Cité ${ia.citations} fois sur ${ia.total}`,
    },
  ];
}

export function etablirProgramme({ controles, defauts, objectif, suivi, ia, le, suite }: Entree): EtapeProgramme[] {
  const defaut = (id: string) => defauts.find((d) => d.id === id);
  const debut = suite.depuis.getTime();

  const corriger = CORRECTIONS.flatMap(({ id, defaut: cle, titre, minutes }): Tache[] => {
    const c = controles.find((x) => x.id === id);
    if (!c) return [];
    if (c.etat === "bon") {
      const preuve = CHEZ_LE_CLIENT.has(id) ? "Vu sur votre site" : "Vu sur Google";
      return [{ id, titre: c.nom, qui: "vous", etapes: [], etat: "fait", cochable: false, preuve }];
    }
    const d = defaut(cle);
    const nous = suite.nousFaisons && !CHEZ_LE_CLIENT.has(id);
    return [
      {
        id,
        titre: c.etat === "a_verifier" ? titre.replace(/^(Mettre|Choisir)/, "Confirmer") : titre,
        qui: nous ? "nous" : "vous",
        minutes: nous ? undefined : minutes,
        etapes: nous ? [] : c.etat === "a_verifier" ? (VERIFIER[id] ?? []) : (d?.etapes ?? []),
        etat: "a_faire",
        cochable: c.etat === "a_verifier" && !nous,
        action: nous ? undefined : (d?.action ?? (CHEZ_LE_CLIENT.has(id) ? undefined : OUVRIR)),
      },
    ];
  });
  const recherche = defaut("recherche");
  if (recherche?.action?.type === "suivre") {
    corriger.push({
      id: "recherche",
      titre: `Suivre la recherche « ${recherche.action.motCle} »`,
      qui: "vous",
      minutes: 1,
      etapes: [recherche.constat, recherche.etapes[0]],
      etat: "a_faire",
      cochable: false,
      action: recherche.action,
    });
  }

  const photos = defaut("photos");
  const completer: Tache[] = [
    photos
      ? { id: "photos", titre: "Ajouter vos photos", qui: "vous", minutes: 20, etapes: photos.etapes, etat: "a_faire", cochable: false, action: photos.action }
      : { id: "photos", titre: "Photos", qui: "vous", etapes: [], etat: "fait", cochable: false, preuve: "Vu sur Google" },
    ...COMPLETER.map(({ id, titre, minutes, etapes }): Tache =>
      suite.nousFaisons
        ? { id, titre, qui: "nous", etapes: [], etat: "a_faire", cochable: false }
        : { id, titre, qui: "vous", minutes, etapes, etat: "a_faire", cochable: true, action: OUVRIR },
    ),
  ];

  const n = suite.demandesSemaine;
  const gagner: Tache[] = [
    {
      id: "avis",
      titre: "Demander un avis à chaque client servi",
      qui: "vous",
      minutes: 5,
      etapes: [
        "Écrivez le nom et le mobile de vos clients du jour, contents ou non.",
        "Chacun reçoit votre demande par SMS deux heures plus tard : c'est automatique.",
      ],
      etat: "continu",
      cochable: false,
      preuve: n === 0 ? "Aucune demande envoyée ces 7 derniers jours" : `${n} demande${n > 1 ? "s" : ""} envoyée${n > 1 ? "s" : ""} ces 7 derniers jours`,
      action: { type: "avis", libelle: "Demander un avis à un client" },
    },
    suite.gestionnaire
      ? {
          id: "reponses",
          titre: "Répondre à chaque avis",
          qui: "nous",
          etapes: ["Nous écrivons la réponse, vous la lisez par e-mail, vous dites OK, nous la publions."],
          etat: "continu",
          cochable: false,
        }
      : {
          id: "reponses",
          titre: "Répondre à chaque avis, bon ou mauvais",
          qui: "vous",
          minutes: 5,
          etapes: [
            "Ouvrez l'onglet « Avis » : collez l'avis, nous écrivons la réponse.",
            "Pour ne plus vous en occuper, ajoutez-nous comme gestionnaire : la marche à suivre est dans le même onglet.",
          ],
          etat: "continu",
          cochable: false,
        },
    suite.publications
      ? {
          id: "publier",
          titre: "Une publication par semaine sur votre fiche",
          qui: "nous",
          etapes: ["Vous la relisez, nous la mettons en ligne après votre accord."],
          etat: "continu",
          cochable: false,
        }
      : {
          id: "publier",
          titre: "Montrer un travail récent",
          qui: "vous",
          minutes: 10,
          etapes: [
            "Ajoutez une photo et deux phrases sur votre fiche Google.",
            "Cela ne fait pas monter la fiche à lui seul : cela montre aux clients que vous êtes actif.",
          ],
          etat: "continu",
          cochable: false,
          action: OUVRIR,
        },
  ];

  const dernier = suivi.map((s) => s.historique[0]?.le).filter(Boolean).sort().at(-1);
  // Le bilan suit le début du programme. Passé, le prochain est un mois plus loin.
  let bilan = debut + 30 * JOUR;
  while (bilan < le.getTime()) bilan += 30 * JOUR;

  return [
    {
      titre: "Corriger votre fiche",
      mots: "Référencement local",
      quand: `Dès aujourd'hui, ${jourFr(le)}`,
      but: suite.nousFaisons
        ? "Votre formule comprend ce travail. Répondez à nos questions dans les réglages : nous modifions la fiche."
        : suite.enEssai
          ? "Suivez le guide, ou laissez-nous faire : nous mettons votre fiche à jour dès votre premier mois payé."
          : "Ce qui empêche un client de vous trouver ou de vous appeler.",
      taches: corriger,
    },
    {
      titre: "Compléter votre fiche",
      mots: "Référencement local et Google Maps",
      quand: debut + 7 * JOUR > le.getTime() ? `Avant le ${jourFr(debut + 7 * JOUR)}` : "Cette semaine",
      but: "Google compare la recherche du client à ce que dit votre fiche.",
      taches: completer,
    },
    {
      titre: "Gagner des avis, semaine après semaine",
      mots: "Google Maps",
      quand: objectif
        ? `Chaque semaine, jusque vers le ${jourFr(le.getTime() + objectif.semaines * 7 * JOUR)}`
        : "Chaque semaine",
      but: objectif
        ? `${objectif.palier < objectif.manque ? "Premier palier" : "Objectif"} : ${objectif.palier} avis de plus, soit ${objectif.semaines} semaine${objectif.semaines > 1 ? "s" : ""} à 2 avis par semaine.`
        : "Vous avez assez d'avis face à vos concurrents. Gardez le rythme : des avis récents rassurent.",
      taches: gagner,
    },
    {
      titre: "Mesurer et ajuster",
      mots: ia === null ? "SEO local" : "SEO local et Visibilité IA",
      quand: `Chaque semaine, puis bilan le ${jourFr(bilan)}`,
      but: "Google ne donne aucun délai pour le classement : nous mesurons, et nous changeons ce qui ne marche pas.",
      taches: [
        {
          id: "mesure",
          titre: "Relever votre place dans 9 secteurs",
          qui: "nous",
          etapes: ["Chaque semaine, tout seul. La carte et les relevés sont plus bas sur cette page."],
          etat: "continu",
          cochable: false,
          preuve: dernier ? `Dernier relevé le ${jourFr(new Date(dernier))}` : "Le premier relevé arrive",
        },
        ...tacheIa(ia),
        {
          id: "bilan",
          titre: `Faire le bilan le ${jourFr(bilan)}`,
          qui: "vous",
          minutes: 5,
          etapes: [
            "Touchez « Scanner à nouveau ».",
            "Regardez les problèmes qui restent, et votre place comparée au premier relevé.",
          ],
          etat: "continu",
          cochable: false,
        },
      ],
    },
  ];
}
