import type { SuiviMotCle } from "@/lib/data";
import { ordinalFr } from "@/lib/format";
import { etablirProgramme, type EtapeProgramme, type Suite } from "@/lib/programme";

/**
 * Le scan d'une fiche Google : ce qui est contrôlé, ce qui ne va pas, et comment
 * le corriger. Le calendrier des corrections est dans programme.ts.
 *
 * L'accueil ne montrait qu'une position. Un client premier partout y lisait que
 * tout allait bien, alors qu'il avait douze avis face à un voisin qui en a 574
 * (Déo, 1er janvier 2027 : « un tableau de bord qui signifie pas grand chose »).
 *
 * Puis : « scanner la fiche, montrer les problèmes et les solutions, pas
 * seulement les avis » (Déo, même jour). D'où la liste de TOUS les contrôles :
 * un client doit voir aussi ce qui est en ordre, et ce que Google ne nous montre
 * pas et qu'il doit vérifier lui-même.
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
  | { type: "ia"; libelle: string }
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

/**
 * Les quatre mots que nos clients cherchent et achètent (Déo, 1er janvier 2027).
 * « Visibilité IA » et pas « AI » : c'est déjà le nom de la fonction.
 */
export const THEMES = ["Référencement local", "SEO local", "Google Maps", "Visibilité IA"] as const;
export type Theme = (typeof THEMES)[number];

/** Sans cette ligne, « référencement » et « SEO » ne disent rien à un artisan. */
export const EN_CLAIR: Record<Theme, string> = {
  "Référencement local": "Ce que Google lit sur votre fiche et votre site",
  "SEO local": "Votre place quand un client cherche votre métier",
  "Google Maps": "Ce que le client voit avant de vous appeler",
  "Visibilité IA": "Ce que répond l'IA quand on lui demande qui appeler",
};

/**
 * `a_verifier` : Google ne nous montre pas ce point. Le client le coche lui-même,
 * et nous ne disons jamais qu'il est bon à sa place.
 */
export interface Controle {
  id: string;
  theme: Theme;
  nom: string;
  etat: "bon" | "probleme" | "a_verifier";
  constat: string;
}

export interface Diagnostic {
  nom: string;
  le: string;
  controles: Controle[];
  defauts: Defaut[];
  programme: EtapeProgramme[];
  /** Pour dire ce que l'abonnement change : voir offre.ts. */
  compte: Compte;
  avis: { nombre: number; objectif: number | null; troisieme: number };
  /** Ce que le client a coché → quand. */
  faites: Record<string, string>;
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
  /** Identifiant Google de la catégorie principale, puis de toutes. */
  type: string | null;
  types: string[];
  /** Google s'arrête à dix. */
  photos: number;
  /** Parmi elles, celles ajoutées par l'entreprise elle-même. */
  photosVous: number;
}

export interface Compte {
  planId: string;
  abonne: boolean;
  /** Fin de l'essai gratuit, date ISO. */
  essaiFin: string | null;
}

/** `possible` : pas dans la formule, mais une première mesure est offerte. */
export type MesureIa = { citations: number; total: number } | "possible" | "attendue";

/** Ce que dit le site indiqué sur la fiche. `null` : il n'y en a pas à lire. */
export interface SiteLu {
  /** `false` : nous n'avons pas pu l'ouvrir. Il peut aussi nous refuser. */
  ouvert: boolean;
  securise: boolean;
  memeTelephone: boolean;
}

/** Dans l'ordre où Google les classe. */
export interface Concurrent {
  placeId: string;
  nom: string;
  avis: number;
  type: string | null;
  categorie: string | null;
}

export interface EntreeDiagnostic {
  fiche: FichePublique;
  site: SiteLu | null;
  /** `null` : pas mesurable, par exemple un nom comme « Taxi Sion ». */
  ia: MesureIa | null;
  compte: Compte;
  /** Nom donné à l'inscription, et ville de la fiche. */
  entreprise: string;
  ville: string | null;
  /** Recherche sur laquelle les concurrents ont été lus. */
  surRecherche: string | null;
  suite: Suite;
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
/** « Services », « Établissement » : Google n'y voit aucun métier. */
const TYPES_VAGUES = new Set(["service", "point_of_interest", "establishment"]);

const DELAI_MODIFICATION =
  "Quelques minutes de votre côté. Google contrôle ensuite la modification : souvent en 10 minutes, parfois jusqu'à 30 jours.";
const DELAI_CLASSEMENT =
  "Google ne donne aucun délai pour le classement. Nous mesurons votre place chaque semaine : vous verrez ici si elle monte.";
/** Sous lequel des quatre mots ranger un problème. */
export function themeDuDefaut(id: string): Theme {
  if (id === "recherche" || id.startsWith("position:")) return "SEO local";
  if (id === "avis" || id === "note" || id === "photos") return "Google Maps";
  return id === "ia" ? "Visibilité IA" : "Référencement local";
}

export const OUVRIR: ActionDiagnostic = { type: "fiche", libelle: "Ouvrir ma fiche Google" };
export const OUVRIR_ETAPE = "Ouvrez votre fiche avec le compte Google qui la gère.";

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

export function pluriel(n: number, mot: string): string {
  return `${n} ${mot}${n > 1 ? "s" : ""}`;
}

/** `null` : assez d'avis, face à trois concurrents. */
function objectifAvis(avis: number, concurrents: Concurrent[]) {
  const troisieme = concurrents.map((c) => c.avis).sort((a, b) => b - a)[2] ?? 0;
  const objectif = Math.max(troisieme, AVIS_MINIMUM);
  if (avis >= objectif) return null;
  const manque = objectif - avis;
  const palier = Math.min(manque, PALIER_AVIS);
  return { troisieme, objectif, manque, palier, semaines: Math.ceil(palier / AVIS_PAR_SEMAINE) };
}

function defautAvis(
  avis: number,
  concurrents: Concurrent[],
  { troisieme, objectif, manque, palier, semaines }: NonNullable<ReturnType<typeof objectifAvis>>,
): Defaut {
  const tries = [...concurrents].sort((a, b) => b.avis - a.avis);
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

/** La catégorie que partagent au moins deux des trois premiers. */
function categorieDesPremiers(concurrents: Concurrent[]): { type: string; nom: string } | null {
  const trois = concurrents.slice(0, 3).filter((c) => c.type && c.categorie && !TYPES_VAGUES.has(c.type));
  const commune = trois.find((c) => trois.filter((x) => x.type === c.type).length >= 2);
  return commune ? { type: commune.type!, nom: commune.categorie! } : null;
}

function defautCategorie(f: FichePublique, premiers: { nom: string }, recherche: string): Defaut {
  return {
    id: "categorie",
    titre: `Votre catégorie n'est pas celle des premiers : « ${f.categorie ?? "aucune"} »`,
    constat: `Sur « ${recherche} », les premiers sont en « ${premiers.nom} ». Google compare la recherche du client à votre catégorie.`,
    solution: "Choisissez la catégorie la plus précise pour votre vrai métier.",
    etapes: [
      OUVRIR_ETAPE,
      "Touchez « Modifier le profil », puis la catégorie.",
      `Si c'est bien votre métier, mettez « ${premiers.nom} » en catégorie principale. Google demande d'en ajouter le moins possible.`,
      `Si ce n'est pas votre métier, gardez votre catégorie et changez la recherche « ${recherche} », plus bas dans « Mots-clés suivis ».`,
    ],
    delai: DELAI_MODIFICATION,
    action: OUVRIR,
  };
}

/** Ce que Google interdit dans un nom : téléphone, adresse web, slogan, mots-clés. */
function nomCharge(nom: string): string | null {
  if ((nom.match(/\d/g) ?? []).length >= 8) return "un numéro de téléphone";
  if (/www\.|https?:|\.(ch|com|fr|net)\b/i.test(nom)) return "une adresse de site";
  if (/[|•★]/.test(nom) || nom.length > 60) return "une liste de mots en plus du nom";
  return null;
}

function defautIa(ia: { citations: number; total: number }, ville: string | null): Defaut {
  return {
    id: "ia",
    titre:
      ia.citations === 0
        ? `L'IA ne vous a jamais cité, sur ${pluriel(ia.total, "question")}`
        : `L'IA vous a cité ${ia.citations} fois sur ${ia.total} seulement`,
    constat: `Nous lui avons demandé, comme un client, qui appeler pour votre métier${ville ? ` à ${nomPropre(ville)}` : ""}. Sans lui donner votre nom.`,
    solution: "Donnez partout les mêmes informations : l'IA lit ce qui est public.",
    etapes: [
      "Cherchez votre entreprise dans les annuaires, comme local.ch. Dans nos essais, l'IA les consulte souvent.",
      "Mettez-y les mêmes nom, adresse, téléphone et site que sur votre fiche Google.",
      "Corrigez les autres problèmes de ce rapport.",
    ],
    delai: "Aucun délai connu : personne ne décide de ce que répond une IA. Elle change aussi de réponse d'une fois à l'autre.",
  };
}

/** « SION », tel que l'écrit Google, devient « Sion ». */
function nomPropre(ville: string): string {
  return ville === ville.toUpperCase()
    ? ville.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (l) => l.toUpperCase())
    : ville;
}

function controlerNom(e: EntreeDiagnostic): { controle: Controle; defaut?: Defaut } {
  const { nom } = e.fiche;
  const base = { id: "nom", theme: THEMES[0], nom: "Nom de l'entreprise" } as const;
  const trop = nomCharge(nom);
  if (trop) {
    return {
      controle: { ...base, etat: "probleme", constat: `Il contient ${trop}` },
      defaut: {
        id: "nom",
        titre: `Le nom de votre fiche contient ${trop}`,
        constat: "Google l'interdit, et peut suspendre la fiche pour cette raison.",
        solution: "Gardez seulement le nom de votre enseigne.",
        etapes: [
          OUVRIR_ETAPE,
          "Touchez « Modifier le profil », puis le nom.",
          "Écrivez le nom de votre enseigne ou de vos factures, sans rien ajouter.",
        ],
        delai: DELAI_MODIFICATION,
        action: OUVRIR,
      },
    };
  }
  const ville = e.ville?.trim();
  const contient = (t: string) => Boolean(ville) && sansAccents(t).includes(sansAccents(ville!));
  return contient(nom) && !contient(e.entreprise)
    ? {
        controle: {
          ...base,
          etat: "a_verifier",
          constat: `« ${nom} » contient votre ville. Google l'accepte seulement si c'est votre vrai nom`,
        },
      }
    : { controle: { ...base, etat: "bon", constat: nom } };
}

export function etablirDiagnostic(e: EntreeDiagnostic): Diagnostic {
  const { fiche: f, recherche: r, site } = e;
  const [FICHE, PLACE, MAPS, IA] = THEMES;
  // Dans l'ordre où il faut les corriger : d'abord ce qui prend cinq minutes.
  const defauts: Defaut[] = [];
  const controles: Controle[] = [];
  const noter = (
    id: string,
    theme: Controle["theme"],
    nom: string,
    etat: Controle["etat"],
    constat: string,
  ) => controles.push({ id, theme, nom, etat, constat });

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
  noter("ferme", FICHE, "Établissement ouvert", f.ouvert ? "bon" : "probleme", f.ouvert ? "Google vous affiche ouvert" : "Google vous affiche fermé");

  const nom = controlerNom(e);
  controles.push(nom.controle);
  if (nom.defaut) defauts.push(nom.defaut);

  const premiers = categorieDesPremiers(e.concurrents);
  if (premiers && e.surRecherche && f.type !== premiers.type && !f.types.includes(premiers.type)) {
    defauts.push(defautCategorie(f, premiers, e.surRecherche));
    noter("categorie", FICHE, "Catégorie", "probleme", `« ${f.categorie ?? "aucune"} », les premiers sont en « ${premiers.nom} »`);
  } else if (!f.type || TYPES_VAGUES.has(f.type)) {
    noter("categorie", FICHE, "Catégorie", "a_verifier", "Google Maps ne montre pas votre métier. Prenez la catégorie la plus précise");
  } else {
    noter("categorie", FICHE, "Catégorie", "bon", f.categorie ?? "");
  }

  // Google demande aux services de transport de ne pas donner d'horaires : leur
  // absence n'est pas un oubli (support.google.com/business/answer/3038177).
  const sansHoraires = f.types.includes("transportation_service");
  const infos: [boolean, string, string, string][] = [
    [f.telephone, "telephone", "Téléphone", "le téléphone"],
    [f.site, "site", "Site web", "le site web"],
    [f.horaires || sansHoraires, "horaires", "Horaires", "les horaires"],
  ];
  const manquantes = infos.filter(([ok]) => !ok).map((x) => x[3]);
  for (const [ok, id, libelle] of infos) {
    noter(id, FICHE, libelle, ok ? "bon" : "probleme", !ok ? "Manque" : id === "horaires" && !f.horaires ? "Pas demandés pour votre métier" : "Rempli");
  }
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
  }

  if (site && !site.ouvert) {
    noter("siteOuvre", FICHE, "Le lien de votre fiche s'ouvre", "a_verifier", "Notre scan n'a pas pu l'ouvrir. Touchez-le pour vérifier");
  } else if (site) {
    noter("siteOuvre", FICHE, "Le lien de votre fiche s'ouvre", "bon", "Il fonctionne");
    noter("siteSecurise", FICHE, "Site sécurisé (cadenas)", site.securise ? "bon" : "probleme", site.securise ? "Oui" : "Non : le navigateur affiche « Non sécurisé »");
    if (!site.securise) {
      defauts.push({
        id: "siteSecurise",
        titre: "Votre site s'affiche « Non sécurisé »",
        constat: "Un client qui touche le lien de votre fiche voit cet avertissement avant votre page.",
        solution: "Faites activer le certificat de sécurité de votre site.",
        etapes: [
          "Écrivez à la personne ou à l'hébergeur qui s'occupe de votre site.",
          "Demandez « le certificat HTTPS, avec redirection ». Il est gratuit chez la plupart des hébergeurs.",
          "Sur votre fiche Google, remplacez l'adresse par celle qui commence par https.",
        ],
        delai: "Souvent le jour même, selon votre hébergeur.",
      });
    }
    if (f.telephone) {
      noter("siteTelephone", FICHE, "Même téléphone sur le site", site.memeTelephone ? "bon" : "probleme", site.memeTelephone ? "Le même que sur la fiche" : "Pas trouvé sur la page");
      if (!site.memeTelephone) {
        defauts.push({
          id: "siteTelephone",
          titre: "Nous ne trouvons pas le téléphone de votre fiche sur votre site",
          constat: "Un client qui passe de Google à votre site doit y retrouver le même numéro. Sinon il hésite, et il appelle ailleurs.",
          solution: "Affichez le même numéro sur votre fiche et sur la page qu'elle ouvre.",
          etapes: [
            "Choisissez le numéro auquel vous répondez toujours.",
            "Mettez-le sur la page de votre site ouverte par votre fiche.",
            "Vérifiez que votre fiche Google porte le même.",
          ],
          delai: "Dix minutes, si vous modifiez votre site vous-même.",
        });
      }
    }
  }

  const objectif = objectifAvis(f.avis, e.concurrents);
  noter("avis", MAPS, "Nombre d'avis", objectif ? "probleme" : "bon", objectif ? `${f.avis}, objectif ${objectif.objectif}` : `${f.avis} avis`);
  if (objectif) defauts.push(defautAvis(f.avis, e.concurrents, objectif));

  if (r) {
    const bon = r.position !== null && r.position <= 3;
    noter("recherche", PLACE, `« ${r.motCle} »`, bon ? "bon" : "probleme", r.position === null ? "Pas dans les 10 premiers, à votre adresse" : `${ordinalFr(r.position)} place à votre adresse`);
    if (!bon) defauts.push(defautRecherche(r, e));
  }

  for (const s of e.suivi) {
    const h = s.historique[0];
    if (!h) continue;
    const bon = h.visibles * 3 >= h.total * 2;
    noter(`position:${s.motCle}`, PLACE, `« ${s.motCle} »`, bon ? "bon" : "probleme", `Parmi les 3 premiers dans ${pluriel(h.visibles, "secteur")} sur ${h.total}`);
    if (bon) continue;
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
        "Corrigez les autres problèmes de ce rapport.",
      ],
      delai: DELAI_CLASSEMENT,
    });
  }

  if (f.note !== null) {
    const bon = f.note >= NOTE_MINIMUM;
    noter("note", MAPS, "Note", bon ? "bon" : "probleme", `${noteFr(f.note)} sur 5`);
    if (!bon) {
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
    }
  }

  const sansLesVotres = f.photos >= PHOTOS_MINIMUM && f.photosVous === 0;
  const nombre = f.photos >= PHOTOS_MAXIMUM_LU ? `${PHOTOS_MAXIMUM_LU} photos ou plus` : pluriel(f.photos, "photo");
  noter("photos", MAPS, "Photos", f.photos < PHOTOS_MINIMUM || sansLesVotres ? "probleme" : "bon", f.photos === 0 ? "Aucune" : sansLesVotres ? `${nombre}, aucune de vous` : nombre);
  if (f.photos < PHOTOS_MINIMUM || sansLesVotres) {
    defauts.push({
      id: "photos",
      titre:
        f.photos === 0
          ? "Votre fiche n'a aucune photo"
          : sansLesVotres
            ? "Aucune photo de votre fiche ne vient de vous"
            : `Votre fiche n'a que ${pluriel(f.photos, "photo")}`,
      constat: "Les photos montrent à un client ce que vous faites, avant qu'il appelle.",
      solution: sansLesVotres
        ? "Ajoutez les vôtres : vous, votre équipe, votre travail."
        : `Ajoutez-en pour arriver à ${PHOTOS_MAXIMUM_LU} : vous, votre équipe, votre travail.`,
      etapes: [
        OUVRIR_ETAPE,
        "Touchez « Ajouter une photo ».",
        "Choisissez vos propres photos, nettes et récentes, d'au moins 720 pixels de côté. Pas d'images achetées.",
      ],
      delai: DELAI_MODIFICATION,
      action: OUVRIR,
    });
  }

  noter("description", FICHE, "Description", "a_verifier", "750 caractères au plus, sans lien ni prix");
  noter("services", FICHE, "Liste de vos services", "a_verifier", "Un par un, avec vos mots de tous les jours");
  noter("pratique", MAPS, "Moyens de paiement et accès", "a_verifier", "Carte, TWINT, accès en fauteuil roulant");
  noter("fetes", MAPS, "Horaires des jours fériés", "a_verifier", "Google conseille de les confirmer, même s'ils ne changent pas");

  const ia = e.ia;
  if (ia === "possible") {
    noter("ia", IA, "L'IA vous conseille-t-elle ?", "a_verifier", "Pas encore mesuré");
  } else if (ia === "attendue") {
    noter("ia", IA, "L'IA vous conseille-t-elle ?", "a_verifier", "Le premier résultat arrive sous 24 heures");
  } else if (ia) {
    const bon = ia.citations * 2 >= ia.total;
    const constat = `Cité ${ia.citations} fois sur ${ia.total}`;
    noter("ia", IA, "L'IA vous conseille-t-elle ?", bon ? "bon" : "probleme", constat);
    if (!bon) defauts.push(defautIa(ia, e.ville));
  }

  controles.sort((a, b) => THEMES.indexOf(a.theme) - THEMES.indexOf(b.theme));

  return {
    nom: f.nom,
    le: e.le.toISOString(),
    controles,
    defauts,
    programme: etablirProgramme({ controles, defauts, objectif, suivi: e.suivi, ia: e.ia, le: e.le, suite: e.suite }),
    compte: e.compte,
    avis: {
      nombre: f.avis,
      objectif: objectif?.objectif ?? null,
      troisieme: objectif?.troisieme ?? 0,
    },
    faites: e.suite.faites,
    noms: e.noms,
  };
}

function noteFr(n: number): string {
  return n.toFixed(1).replace(".", ",");
}
