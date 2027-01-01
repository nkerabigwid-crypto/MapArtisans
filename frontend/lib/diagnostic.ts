import type { SuiviMotCle } from "@/lib/data";
import { ordinalFr } from "@/lib/format";

/**
 * Le diagnostic d'une fiche Google : ce qui ne va pas, et comment le corriger.
 *
 * L'accueil ne montrait qu'une position. Un client premier partout y lisait que
 * tout allait bien, alors qu'il avait douze avis face à un voisin qui en a 574
 * (Déo, 1er janvier 2027 : « un tableau de bord qui signifie pas grand chose »).
 *
 * CE QU'ON NE PROMET PAS
 *
 * Aucun délai pour le classement : Google n'en donne pas. Les durées écrites ici
 * sont soit annoncées par Google (le contrôle d'une modification), soit un
 * calcul que le lecteur peut refaire (tant d'avis manquants, à deux par semaine).
 *
 * Fonction pure, sans réseau : voir server/tracking/diagnostic.ts pour la collecte.
 */

export type ActionDiagnostic =
  | { type: "avis"; libelle: string }
  | { type: "fiche"; libelle: string }
  | { type: "suivre"; libelle: string; motCle: string; remplace: string | null };

export interface Defaut {
  id: string;
  titre: string;
  constat: string;
  /** Nombre d'avis, du plus fourni au client lui-même. */
  comparaison?: { nom: string; avis: number; vous: boolean }[];
  solution: string;
  etapes: string[];
  delai: string;
  action?: ActionDiagnostic;
}

export interface Diagnostic {
  nom: string;
  le: string;
  defauts: Defaut[];
  bien: string[];
  /** place_id du premier classé → son nom, pour la carte des secteurs. */
  noms: Record<string, string>;
}

/** Ce que Google montre à tout le monde. Lu à l'affichage, jamais conservé. */
export interface FichePublique {
  nom: string;
  ouvert: boolean;
  note: number | null;
  avis: number;
  telephone: boolean;
  site: boolean;
  horaires: boolean;
  categorie: string | null;
  /** Google s'arrête à dix. */
  photos: number;
}

export interface Concurrent {
  placeId: string;
  nom: string;
  avis: number;
}

export interface EntreeDiagnostic {
  fiche: FichePublique;
  concurrents: Concurrent[];
  suivi: SuiviMotCle[];
  motsClesMax: number;
  /** L'autre façon de chercher ce métier, mesurée à l'adresse du client. */
  recherche: { motCle: string; mot: string; position: number | null; premier: string | null } | null;
  noms: Record<string, string>;
  le: Date;
}

const AVIS_PAR_SEMAINE = 2;
/** Au-delà, l'objectif décourage : on fixe d'abord un palier. */
const PALIER_AVIS = 20;
const AVIS_MINIMUM = 10;
const PHOTOS_MINIMUM = 5;
const PHOTOS_MAXIMUM_LU = 10;
const NOTE_MINIMUM = 4.2;

const DELAI_MODIFICATION =
  "Quelques minutes de votre côté. Google contrôle ensuite la modification : souvent en 10 minutes, parfois jusqu'à 30 jours.";
const DELAI_CLASSEMENT =
  "Google ne donne aucun délai pour le classement. Nous mesurons votre place chaque semaine : vous verrez ici si elle monte.";
const OUVRIR: ActionDiagnostic = { type: "fiche", libelle: "Ouvrir ma fiche Google" };
const OUVRIR_ETAPE = "Ouvrez votre fiche avec le compte Google qui la gère.";

export function sansAccents(t: string): string {
  return t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function enumerer(mots: string[]): string {
  return mots.length < 2 ? (mots[0] ?? "") : `${mots.slice(0, -1).join(", ")} et ${mots.at(-1)}`;
}

function pluriel(n: number, mot: string): string {
  return `${n} ${mot}${n > 1 ? "s" : ""}`;
}

function defautAvis(avis: number, concurrents: Concurrent[]): Defaut | null {
  const tries = [...concurrents].sort((a, b) => b.avis - a.avis);
  const troisieme = tries[2]?.avis ?? 0;
  const objectif = Math.max(troisieme, AVIS_MINIMUM);
  if (avis >= objectif) return null;

  const manque = objectif - avis;
  const palier = Math.min(manque, PALIER_AVIS);
  const semaines = Math.ceil(palier / AVIS_PAR_SEMAINE);
  const devant = tries.filter((c) => c.avis > avis).slice(0, 3);

  return {
    id: "avis",
    titre: avis === 0 ? "Vous n'avez aucun avis" : `Vous avez trop peu d'avis : ${avis}`,
    constat:
      troisieme >= AVIS_MINIMUM
        ? `Trois concurrents en ont ${troisieme} ou plus. Google tient compte du nombre d'avis et de la note pour classer les fiches.`
        : "Google tient compte du nombre d'avis et de la note pour classer les fiches.",
    comparaison: devant.length
      ? [
          ...devant.map((c) => ({ nom: c.nom, avis: c.avis, vous: false })),
          { nom: "Vous", avis, vous: true },
        ]
      : undefined,
    solution: "Demandez un avis à chaque client servi, content ou non.",
    etapes: [
      "Touchez le bouton ci-dessous.",
      "Écrivez le nom et le mobile de vos clients du jour.",
      "Chacun reçoit votre demande par SMS deux heures plus tard.",
    ],
    delai:
      palier < manque
        ? `Premier palier : ${palier} avis de plus, soit ${semaines} semaines avec ${AVIS_PAR_SEMAINE} avis par semaine.`
        : `Il vous manque ${palier} avis pour arriver à ${objectif} : ${pluriel(semaines, "semaine")} avec ${AVIS_PAR_SEMAINE} avis par semaine.`,
    action: { type: "avis", libelle: "Demander un avis à un client" },
  };
}

function defautRecherche(
  r: NonNullable<EntreeDiagnostic["recherche"]>,
  e: EntreeDiagnostic,
): Defaut {
  const suivis = e.suivi.map((s) => s.motCle);
  const place = suivis.length < e.motsClesMax;
  const remplace = !place && e.motsClesMax === 1 ? suivis[0] : null;
  const categorie = e.fiche.categorie;

  return {
    id: "recherche",
    titre:
      r.position === null
        ? `« ${r.motCle} » : vous n'êtes pas dans les 10 premiers`
        : `« ${r.motCle} » : vous êtes ${ordinalFr(r.position)}`,
    constat: `Google montre trois fiches, les autres sont cachées derrière « Plus de résultats ».${
      r.premier ? ` Le premier est ${r.premier}.` : ""
    }`,
    solution: "Suivez cette recherche, puis travaillez votre fiche et vos avis pour remonter.",
    etapes: [
      place
        ? "Touchez le bouton ci-dessous. La première mesure, dans 9 secteurs, arrive en quelques minutes."
        : remplace
          ? `Votre formule suit une seule recherche : mettez celle-ci à la place de « ${remplace} », ou passez à Essentiel pour en suivre cinq.`
          : "Vous suivez déjà toutes les recherches de votre formule : retirez-en une plus bas pour ajouter celle-ci.",
      categorie && sansAccents(categorie).includes(sansAccents(r.mot))
        ? `Votre catégorie Google, « ${categorie} », est la bonne : gardez-la.`
        : `Sur votre fiche Google, ajoutez « ${r.mot} » à vos catégories et à vos services, si vous le proposez vraiment.`,
      "Demandez un avis à chaque client servi.",
    ],
    delai: DELAI_CLASSEMENT,
    action:
      place || remplace
        ? {
            type: "suivre",
            libelle: remplace ? `Suivre à la place de « ${remplace} »` : "Suivre cette recherche",
            motCle: r.motCle,
            remplace,
          }
        : undefined,
  };
}

export function etablirDiagnostic(e: EntreeDiagnostic): Diagnostic {
  const { fiche: f, recherche: r } = e;
  // Dans l'ordre où il faut les corriger : d'abord ce qui prend cinq minutes.
  const defauts: Defaut[] = [];
  const bien: string[] = [];

  if (!f.ouvert) {
    defauts.push({
      id: "ferme",
      titre: "Google vous affiche comme fermé",
      constat: "Un client qui vous trouve lit que votre établissement est fermé.",
      solution: "Indiquez à Google que vous êtes ouvert.",
      etapes: [
        OUVRIR_ETAPE,
        "Touchez « Modifier le profil », puis « Horaires ».",
        "Choisissez « Ouvert », puis enregistrez.",
      ],
      delai: DELAI_MODIFICATION,
      action: OUVRIR,
    });
  }

  const infos: [boolean, string, string][] = [
    [f.telephone, "téléphone", "le téléphone"],
    [f.site, "site web", "le site web"],
    [f.horaires, "horaires", "les horaires"],
  ];
  const manquantes = infos.filter(([ok]) => !ok).map(([, , avecArticle]) => avecArticle);
  if (manquantes.length) {
    defauts.push({
      id: "infos",
      titre: `Votre fiche est incomplète : il manque ${enumerer(manquantes)}`,
      constat:
        "Google l'écrit : une fiche complète et exacte a plus de chances d'apparaître dans les recherches proches.",
      solution: `Ajoutez ${enumerer(manquantes)}.`,
      etapes: [
        OUVRIR_ETAPE,
        "Touchez « Modifier le profil ».",
        "Remplissez ce qui manque, puis enregistrez.",
      ],
      delai: DELAI_MODIFICATION,
      action: OUVRIR,
    });
  } else {
    bien.push(`Fiche remplie : ${enumerer(infos.map(([, nom]) => nom))}`);
  }

  const avis = defautAvis(f.avis, e.concurrents);
  if (avis) defauts.push(avis);
  else bien.push(`${f.avis} avis`);

  if (r && (r.position === null || r.position > 3)) defauts.push(defautRecherche(r, e));
  else if (r) bien.push(`« ${r.motCle} » : ${ordinalFr(r.position)} place à votre adresse`);

  for (const s of e.suivi) {
    const h = s.historique[0];
    if (!h) continue;
    const ou = h.visibles === h.total ? `les ${h.total} secteurs` : `${h.visibles} secteurs sur ${h.total}`;
    if (h.visibles * 3 >= h.total * 2) {
      bien.push(`« ${s.motCle} » : parmi les 3 premiers dans ${ou}`);
      continue;
    }
    defauts.push({
      id: `position:${s.motCle}`,
      titre:
        h.visibles === 0
          ? `« ${s.motCle} » : vous n'êtes dans les 3 premiers nulle part`
          : `« ${s.motCle} » : vous êtes dans les 3 premiers dans ${pluriel(h.visibles, "secteur")} sur ${h.total}`,
      constat:
        "Google montre trois fiches, les autres sont cachées derrière « Plus de résultats ». La distance compte aussi : loin de votre adresse, un voisin part avec un avantage.",
      solution: "Gagnez des avis et gardez une fiche complète, à jour, avec des photos récentes.",
      etapes: [
        "Regardez la carte plus bas : les points orange et rouges sont les secteurs à gagner.",
        "Demandez un avis à chaque client servi, dans ces secteurs aussi.",
        "Corrigez les autres défauts de ce rapport.",
      ],
      delai: DELAI_CLASSEMENT,
    });
  }

  if (f.note !== null && f.note < NOTE_MINIMUM) {
    defauts.push({
      id: "note",
      titre: `Votre note est basse : ${noteFr(f.note)} sur 5`,
      constat: "C'est le premier chiffre que voit un client, à côté de celui de vos concurrents.",
      solution: "Répondez à chaque avis, et demandez le leur à tous vos clients.",
      etapes: [
        "Répondez calmement aux avis négatifs : les prochains clients lisent votre réponse.",
        "Corrigez ce qui revient plusieurs fois dans les reproches.",
        "Demandez un avis à chaque client servi, content ou non.",
      ],
      delai: "La note est une moyenne : elle bouge à chaque nouvel avis.",
      action: { type: "avis", libelle: "Demander un avis à un client" },
    });
  } else if (f.note !== null) {
    bien.push(`Note de ${noteFr(f.note)} sur 5`);
  }

  if (f.photos < PHOTOS_MINIMUM) {
    defauts.push({
      id: "photos",
      titre: f.photos === 0 ? "Votre fiche n'a aucune photo" : `Votre fiche n'a que ${pluriel(f.photos, "photo")}`,
      constat: "Les photos montrent à un client ce que vous faites, avant qu'il appelle.",
      solution: `Ajoutez-en pour arriver à ${PHOTOS_MAXIMUM_LU} : vous, votre équipe, votre travail.`,
      etapes: [
        OUVRIR_ETAPE,
        "Touchez « Ajouter une photo ».",
        "Choisissez vos propres photos, nettes et récentes. Pas d'images achetées.",
      ],
      delai: DELAI_MODIFICATION,
      action: OUVRIR,
    });
  } else {
    bien.push(f.photos >= PHOTOS_MAXIMUM_LU ? `${PHOTOS_MAXIMUM_LU} photos ou plus` : `${f.photos} photos`);
  }

  return { nom: f.nom, le: e.le.toISOString(), defauts, bien, noms: e.noms };
}

function noteFr(n: number): string {
  return n.toFixed(1).replace(".", ",");
}
