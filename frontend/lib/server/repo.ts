// PAS de `import "server-only"` ici, volontairement : ce module est aussi
// importé par workers/reviewWorker.ts, qui tourne comme un processus Node
// autonome, hors du bundler de Next. Le paquet `server-only` lève de façon
// INCONDITIONNELLE dès qu'il est chargé ailleurs que sous le bundler de Next
// (c'est ce dernier, et lui seul, qui sait le neutraliser) — l'ajouter ici
// ferait planter le worker au démarrage. La frontière réelle est déjà tenue
// autrement : rien sous lib/server/ n'est importé par un composant "use
// client" (vérifié), et chaque route Next qui l'utilise déclare elle-même
// `export const runtime = "nodejs"`.
import type { InfosFiche } from "@/lib/ficheInfos";
import type { MagicLinkRecord } from "./magicLink";
import { genererWidgetKey } from "./assistant/access";
import { hashPassword } from "./password";
import type { AgencyBrandingRecord } from "./branding";
import { pgRepo } from "./pgRepo";
import { DELAI_IMPAYE_JOURS, accesAutorise, type EtatAbonnement } from "./essai";
import { deGoogle, type EtatReponse, type Fusion } from "./google/avis";
import { idSansAcces } from "./google/identifiant";
import { PLANS, prixParMoisCentimes, type Periode } from "@/lib/data";

/**
 * Accès aux données, derrière une interface.
 *
 * Les routes HTTP ne parlent jamais à Prisma directement. Ce découplage sert
 * trois choses concrètes :
 *
 * · Les règles d'autorisation se testent sans base de données — c'est le cas
 *   aujourd'hui, PostgreSQL n'étant pas encore déployé.
 * · Le jour où Prisma remplace l'implémentation mémoire, aucune route ne bouge.
 * · Les requêtes restent groupées à un seul endroit, ce qui rend visible d'un
 *   coup d'œil si l'une d'elles oublie de filtrer par propriétaire.
 *
 * L'implémentation en mémoire ci-dessous n'est PAS un simulacre de confort :
 * elle applique exactement les mêmes règles de propriété que devra appliquer la
 * version Prisma. Un test qui passe ici doit passer là.
 */

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  role: "artisan" | "agency" | "admin";
  /** Destinataire du rapport SMS — users.phone_number au schéma. */
  phoneNumber: string | null;
}

export interface EssaiARappeler {
  companyId: string;
  companyName: string;
  /** Mobile du titulaire. Les comptes sans numéro sont écartés en amont. */
  phoneNumber: string;
}

export interface ClientRecord {
  /** E.164. Sert de clé : c'est la seule donnée toujours présente. */
  phone: string;
  /** Nom si l'assistant l'a recueilli, sinon `null`. */
  name: string | null;
  /** Dernière demande d'avis ENVOYÉE, ou `null`. */
  dernierAvisDemande: Date | null;
  /** Dernier rendez-vous connu, ou `null`. */
  dernierRendezVous: Date | null;
  /** Envoi automatique prévu, s'il y en a un en attente. */
  avisPrevuLe: Date | null;
  /** Pourquoi la dernière demande n'est pas partie. `null` si tout va bien. */
  avisNonEnvoye: string | null;
  /** `true` si ce numéro a demandé à ne plus être sollicité. */
  desabonne: boolean;
}

/** Demande d'avis en attente d'envoi. Voir db/migrations/031_avis_automatiques.sql. */
export interface DemandeAvisDue {
  id: string;
  googleProfileId: string;
  clientPhone: string;
  clientName: string | null;
}

/** Un relevé de position enregistré, tel qu'il a été mesuré. */
export interface ReleveRecord {
  motCle: string;
  points: unknown;
  le: Date;
}

export interface MotCleSuiviRecord {
  motCle: string;
  dernierReleve: Date | null;
}

export interface RendezVousRecord {
  id: string;
  googleProfileId: string;
  clientName: string;
  clientPhone: string;
  clientEmail: string | null;
  requestedAt: Date;
  details: string | null;
  status: "confirmed" | "honored" | "canceled";
}

/** Un point de série temporelle : un jour ou un mois, et sa valeur. */
export interface PointSerie {
  /** `2026-09-02` pour un jour, `2026-09` pour un mois. */
  cle: string;
  inscriptions: number;
  /** Revenu facturé, en centimes. */
  revenuCentimes: number;
}

/**
 * Une entreprise, telle que la console d'administration a le droit de la
 * montrer.
 *
 * CE QUI N'EST PAS DANS CETTE FORME, ET POURQUOI
 *
 * Ni adresse e-mail, ni téléphone, ni nom de personne. La console dit QUI est
 * client — pas comment le joindre. Une page web qui liste les coordonnées de
 * tous les clients devient, le jour d'une intrusion, la fuite elle-même ; le
 * nom d'entreprise, lui, est déjà public sur Google Maps.
 *
 * Pour joindre quelqu'un, `db/lister-essais.sh` donne les adresses depuis le
 * serveur, à qui a déjà l'accès SSH.
 */
export interface LigneEntreprise {
  entreprise: string;
  /** Palier souscrit, `null` tant qu'aucun n'a été choisi. */
  palier: string | null;
  /**
   * Jours avant la fin de l'essai. Négatif si l'essai est déjà passé, `null`
   * hors essai — un compte dont la fiche n'est pas rattachée n'en consomme
   * aucun.
   */
  joursRestants: number | null;
}

/**
 * Consommation SMS d'une entreprise sur le mois en cours.
 *
 * Le SMS est le seul coût variable non borné du produit : cinq à dix centimes
 * pièce, dix à cinquante fois une réponse générée par l'IA. C'est donc la
 * seule ligne dont un dépassement se voit sur la facture Twilio avant de se
 * voir ailleurs.
 *
 * Le compteur porte sur l'ENTREPRISE et non sur la fiche : le plafond découle
 * du palier souscrit, et une agence détenant plusieurs fiches consomme un
 * seul plafond.
 */
export interface LigneSms {
  entreprise: string;
  /** Palier souscrit — c'est lui qui détermine le plafond. */
  palier: string | null;
  envoyes: number;
}

/** Ce qu'il faut pour lancer un relevé : la fiche, et le mot-clé à interroger. */
export interface MotCleARelever {
  id: string;
  googleProfileId: string;
  motCle: string;
  placeId: string;
  latitude: number;
  longitude: number;
  /** Oriente les résultats Google. `CH` pour la Suisse. */
  pays: string;
}

/** Une fiche dont il faut demander à l'IA si elle la cite. */
export interface FichePourVisibiliteIa {
  googleProfileId: string;
  nom: string;
  ville: string;
  tradeType: string;
  pays: string;
}

/** Une question posée à l'IA, et si l'entreprise était dans la réponse. */
export interface QuestionIaRecord {
  question: string;
  citee: boolean;
  le: Date;
}

export interface StatistiquesAdmin {
  // --- Abonnements. Ce sont les chiffres qu'on regarde le matin.
  /** Comptes qui PAIENT : `active` ou `past_due`. */
  abonnesActifs: number;
  essaisEnCours: number;
  essaisExpires: number;
  /**
   * Revenu mensuel récurrent, en centimes.
   *
   * Somme des tarifs des abonnements actifs — la seule mesure qui dise ce que
   * vaut le mois prochain. Le cumul des factures, lui, raconte le passé.
   */
  mrrCentimes: number;
  /** Abonnés actifs ÷ comptes créés. Zéro tant que personne n'a payé. */
  tauxConversionPourMille: number;

  // --- Séries, pour voir le mouvement plutôt qu'une photo.
  parJour: PointSerie[];
  parMois: PointSerie[];

  comptes: number;
  entreprises: number;
  fiches: number;
  /** Répartition des abonnements par statut. */
  abonnements: Record<string, number>;
  /** Répartition des entreprises par palier. */
  paliers: Record<string, number>;
  avis: number;
  avisEnAttente: number;
  demandesAvis: number;
  desabonnements: number;
  smsCeMois: number;
  facturesEmises: number;
  /** Montant facturé depuis toujours, en centimes. */
  montantFactureCentimes: number;

  // --- QUI, et non plus seulement COMBIEN.
  //
  // Les compteurs ci-dessus disent « 3 essais en cours » et s'arrêtent là.
  // Savoir lesquels est ce qui permet d'agir avant l'échéance.
  /** Comptes qui paient : `active` ou `past_due`. */
  abonnes: LigneEntreprise[];
  /** Essais non échus, le plus proche de l'échéance en premier. */
  essais: LigneEntreprise[];
  /**
   * Inscrits dont la fiche Google n'est pas rattachée.
   *
   * L'essai démarre au rattachement, pas à l'inscription : ces comptes n'ont
   * pas de `trialEndsAt` et seraient invisibles partout sans cette liste — ni
   * dans les essais, ni dans les abonnés.
   */
  attenteFiche: LigneEntreprise[];
  /**
   * SMS du mois, par entreprise, le plus gros consommateur en tête.
   *
   * `smsCeMois` donne le total ; celui-ci dit d'où il vient. Un total qui
   * double sans qu'on sache quel compte l'a fait doubler ne permet aucune
   * décision.
   */
  smsParEntreprise: LigneSms[];
}

export interface PostRecord {
  id: string;
  googleProfileId: string;
  content: string;
  topicTag: string | null;
  scheduledAt: Date;
  status: "published" | "scheduled" | "draft";
  createdAt: Date;
}

export interface AssistantSettingsRecord {
  googleProfileId: string;
  widgetKey: string;
  allowedOrigins: string[];
  faqContext: string | null;
  widgetColor: string;
  dailyMessageLimit: number;
  isActive: boolean;
  /** Site relu pour l'assistant. `null` tant que rien n'a été lu. */
  siteUrl: string | null;
  siteTexte: string | null;
  sitePages: number;
  siteLuLe: Date | null;
}

/** Une question de client et la réponse de l'entreprise. */
export interface FaqAssistantRecord {
  id: string;
  question: string;
  /** `null` : posée par un visiteur, l'entreprise n'a pas encore répondu. */
  reponse: string | null;
  fois: number;
}

export interface FactureRecord {
  numero: string;
  userId: string;
  clientNom: string;
  clientEmail: string | null;
  designation: string;
  montantCentimes: number;
  devise: string;
  /** IDE en vigueur à l'émission. `null` = émetteur non assujetti. */
  tvaIde: string | null;
  emiseLe: Date;
  payeeLe: Date | null;
}

/** Une fiche Google à préparer, lancée par le premier mois encaissé. */
export interface PreparationFiche extends EtatAbonnement {
  companyId: string;
  userId: string;
  companyName: string;
  planId: string;
  demandeeLe: Date;
  infos: InfosFiche | null;
  infosLe: Date | null;
  preteLe: Date | null;
}

export interface CompanyRecord {
  id: string;
  userId: string;
  companyName: string;
  tradeType: string;
  /**
   * Palier souscrit. La colonne existait depuis la migration 009 et n'était pas
   * exposée : le contrôle d'accès aux fonctionnalités payantes ne pouvait donc
   * pas s'appuyer dessus côté serveur.
   */
  planId: string;

  // --- Abonnement. Colonnes présentes depuis l'origine, exposées seulement
  // maintenant : le tableau de bord affichait un abonnement de démonstration.
  country: string;
  /** Par mois, même à l'année. */
  planAmount: number;
  periode: Periode;
  stripeCustomerId: string | null;
  /** Abonnement Stripe en cours. `null` avant la première souscription. */
  stripeSubscriptionId: string | null;
  subscriptionStatus: "incomplete" | "trialing" | "active" | "past_due" | "canceled";
  paymentFailedAt: Date | null;
  gracePeriodEndsAt: Date | null;
  canceledAt: Date | null;
  /** L'arrêt a été annoncé au client et à nous. `null` dès qu'il paie. */
  arretSignaleLe: Date | null;
  /**
   * Fin de l'essai gratuit. `null` = aucun essai en cours.
   *
   * Distinct de `gracePeriodEndsAt` : la grâce couvre un client PAYANT dont le
   * prélèvement a échoué, l'essai couvre quelqu'un qui n'a jamais payé. Les
   * confondre rendrait impossible de distinguer « votre carte a été refusée »
   * de « votre essai est terminé ».
   */
  trialEndsAt: Date | null;
  /**
   * Rattachement de la première fiche : moment où l'essai commence vraiment.
   * `null` tant qu'aucune fiche n'est rattachée.
   */
  trialStartedAt: Date | null;
}

export interface GoogleProfileRecord {
  id: string;
  companyId: string;
  /**
   * Identifiant Google de l'établissement, forme `locations/123…`.
   *
   * C'est la clé de rapprochement lors d'une reconnexion : l'identifiant
   * interne change à chaque insertion, celui-ci non.
   */
  googleLocationId: string;
  /**
   * Place ID (`ChIJ…`). C'est l'identifiant qu'attend un lien d'avis Google,
   * distinct de `googleLocationId` utilisé par l'API. `null` tant que Google
   * ne le publie pas — la fiche existe alors, mais la demande d'avis par SMS
   * et le QR code n'ont pas de cible.
   */
  placeId: string | null;
  businessName: string;
  city: string;
  aiAutoReply: boolean;
  /**
   * Chiffré au repos — voir lib/server/crypto.ts.
   * Correspond à la colonne `google_access_token` du schéma ; le suffixe `Enc`
   * n'existe que côté application, pour rappeler à la lecture que la valeur
   * n'est jamais en clair.
   */
  googleAccessTokenEnc: string | null;
  /**
   * Centre de la Geo-Grid. `null` tant que Google ne les a pas fournies — la
   * migration 019 les a rendues optionnelles pour cette raison.
   *
   * Sans elles, la grille n'a pas de centre et le suivi de position ne peut
   * pas démarrer : `listerMotsClesARelever` écarte donc ces fiches.
   */
  latitude: number | null;
  longitude: number | null;

  // --- Champs DÉRIVÉS, pas des colonnes de google_profiles.
  // Ils résument le dernier relevé et proviennent de `rank_trackings`. La
  // version Prisma devra les calculer par jointure sur le scan le plus récent,
  // et non ajouter ces colonnes à la table — les dupliquer créerait deux
  // sources de vérité pour la même position.
  bestPosition: number | null;
  previousPosition: number | null;
  callsGenerated: number;
  directionsGenerated: number;
  /** Demande d'avis automatique après un rendez-vous honoré. Tout ou rien. */
  avisAutomatique: boolean;
  /** Le client nous a ajoutés comme gestionnaire de sa fiche. `null` sinon. */
  gestionnaireDepuis?: Date | null;
  /** Il a connecté son compte Google : nous lisons et publions par l'API. */
  googleConnecteLe?: Date | null;
  googleAvisLusLe?: Date | null;
  /** Google nous refuse l'accès depuis cette date : à reconnecter. */
  googleCoupeLe?: Date | null;
  /** Jour de l'ajout de la fiche : le programme de corrections part de là. */
  creeLe?: Date | null;
}

/** Ce qu'il faut pour composer le rapport SMS d'une fiche. */
export interface WeeklyStatsRecord {
  googleProfileId: string;
  businessName: string;
  /** Destinataire — users.phone_number du propriétaire de la fiche. */
  phoneNumber: string;
  bestPosition: number | null;
  previousPosition: number | null;
  /** `null` = pas mesuré. Un zéro inventé serait une fausse information. */
  callsGenerated: number | null;
  directionsGenerated: number | null;
  pendingReviews: number;
  /**
   * Marque à faire figurer dans le SMS. `null` pour les clients directs, qui
   * reçoivent « MapArtisans » ; renseigné quand la fiche appartient à une
   * agence en marque blanche — l'artisan ne doit alors jamais voir notre nom.
   */
  brandName: string | null;
}

export interface ReviewRecord {
  id: string;
  googleProfileId: string;
  googleReviewId: string;
  reviewerName: string | null;
  rating: 1 | 2 | 3 | 4 | 5;
  /**
   * `null` pour un avis « étoiles seules » : Google autorise une note sans
   * texte, et ces avis-là arrivent bel et bien par l'API. Les traiter comme
   * une chaîne vide ferait passer `Avis : ""` au modèle, qui inventerait un
   * contenu inexistant pour avoir quelque chose à quoi répondre.
   */
  comment: string | null;
  aiReplyDraft: string | null;
  replyText: string | null;
  /** `approved` = en ligne sur Google. L'accord du client, lui, est `accordLe`. */
  status: "pending" | "approved" | "failed";
  /** E-mail « votre OK ? » envoyé au client. */
  demandeLe?: Date | null;
  /** Le client a dit OK à `aiReplyDraft`, qui ne bouge plus. */
  accordLe?: Date | null;
  /** Il préfère ne pas répondre à cet avis. */
  refusLe?: Date | null;
  /** Jour où l'avis a été laissé. `null` pour un avis collé à la main. */
  avisLe?: Date | null;
  /** Remise à Google après l'accord. Google la relit avant de la montrer. */
  envoyeeLe?: Date | null;
  /** Google n'a pas accepté la réponse : à changer. */
  refuseeGoogleLe?: Date | null;
  /** Plus sur Google depuis cette lecture. Gardé un mois au plus. */
  disparuLe?: Date | null;
  /** Le client en a été prévenu par e-mail. */
  disparuAnnonceLe?: Date | null;
}

/** Notre accès à la fiche du client. Le jeton est chiffré, comme en base. */
export interface ConnexionGoogle {
  compte: string | null;
  locationId: string;
  refreshTokenEnc: string | null;
  coupeLe: Date | null;
}

/** À la connexion, seuls les avis de la dernière semaine reçoivent une réponse d'office. */
export const AVIS_RECENTS_MS = 7 * 24 * 3600 * 1000;

/** Avis saisi à la main : Google ne nous a pas donné son identifiant. */
export const PREFIXE_AVIS_SAISI = "manuel:";

/** Ce qu'il faut savoir d'une fiche pour lui produire une vidéo. */
export interface FichePourVideo {
  googleProfileId: string;
  companyId: string;
  businessName: string;
  city: string;
  tradeType: string;
  /** Fixe la cadence — voir lib/server/video/cadence.ts. */
  planId: string | null;
  subscriptionStatus: string;
  trialEndsAt: Date | null;
  gracePeriodEndsAt: Date | null;
}

export interface Repo {
  findUserByEmail(email: string): Promise<UserRecord | null>;
  findUserById(id: string): Promise<UserRecord | null>;
  createUser(email: string, password: string): Promise<UserRecord>;
  /** Enregistre le numéro de mobile. Null efface — un artisan peut se raviser. */
  setUserPhone(userId: string, phoneNumber: string | null): Promise<void>;
  /**
   * Crée l'entreprise d'un utilisateur.
   *
   * `tradeType` doit avoir été validé par `resolveTrade()` AVANT l'appel : un
   * identifiant hors catalogue écrit ici contamine tout ce qui suit, à
   * commencer par le prompt de génération des réponses aux avis.
   */
  createCompany(input: {
    userId: string;
    companyName: string;
    tradeType: string;
    country: string;
  }): Promise<CompanyRecord>;
  /**
   * Entreprise de cet utilisateur, pour y rattacher une fiche Google.
   *
   * Renvoie la plus ancienne s'il en a plusieurs : le rattachement automatique
   * ne doit pas deviner. Une agence multi-entreprises choisira explicitement,
   * quand cet écran existera.
   */
  findCompanyForUser(userId: string): Promise<CompanyRecord | null>;

  /**
   * Crée ou met à jour la fiche Google d'un établissement.
   *
   * La clé est `googleLocationId`, pas l'identifiant interne : un artisan qui
   * reconnecte sa fiche (jeton révoqué, changement de compte Google) doit
   * retrouver SA fiche avec son historique d'avis, pas en créer une seconde.
   */
  upsertGoogleProfile(input: {
    companyId: string;
    googleLocationId: string;
    /** Place ID (`ChIJ…`) : c'est lui qu'attend un lien d'avis Google. */
    placeId: string | null;
    businessName: string;
    address: string | null;
    city: string | null;
    latitude: number | null;
    longitude: number | null;
    accessTokenEnc: string | null;
    refreshTokenEnc: string | null;
  }): Promise<GoogleProfileRecord>;

  /** Fiches accessibles à cet utilisateur — jamais toutes les fiches. */
  listProfilesForUser(userId: string): Promise<GoogleProfileRecord[]>;
  /**
   * Renvoie la fiche UNIQUEMENT si elle appartient à cet utilisateur.
   * Le filtre est dans la requête, pas dans l'appelant : c'est la seule façon
   * de garantir qu'aucune route ne puisse l'oublier.
   */
  findProfileForUser(userId: string, profileId: string): Promise<GoogleProfileRecord | null>;
  /**
   * Nombre de fiches déjà rattachées à cet utilisateur.
   *
   * Sert au contrôle de plafond avant création (`peutAjouterFiche`). Compte
   * bien les fiches de TOUTES ses entreprises : une agence en détient
   * plusieurs, et le plafond porte sur le total, pas sur chaque entreprise.
   */
  countProfilesForUser(userId: string): Promise<number>;

  // --- Réservé au worker : traversée interne, pas de notion de propriétaire.
  // Un worker de fond n'agit pas « au nom » d'une requête HTTP authentifiée —
  // il balaie l'ensemble des fiches pour lesquelles le travail est dû. Séparer
  // ces méthodes des méthodes ci-dessus rend visible, à la lecture d'une route
  // HTTP, qu'aucune d'elles ne devrait jamais appeler celles-ci directement.
  listProfilesWithAutoReplyEnabled(): Promise<GoogleProfileRecord[]>;
  /**
   * TOUS les avis d'une fiche, le plus récent d'abord. Sans ceux qui ont
   * disparu de Google : voir `listerAvisDisparus`.
   *
   * Distinct de `listPendingReviews`, réservé au worker : le tableau de bord
   * doit montrer les avis déjà traités autant que ceux en attente, sans quoi
   * l'artisan croit n'avoir jamais reçu d'avis.
   */
  listReviewsForProfile(profileId: string, limite?: number): Promise<ReviewRecord[]>;
  /** Plus sur Google, gardés un mois au plus. Le dernier disparu d'abord. */
  listerAvisDisparus(profileId: string): Promise<ReviewRecord[]>;
  noterDisparitionsAnnoncees(reviewIds: string[]): Promise<void>;
  /**
   * Avis auxquels préparer une réponse : jamais demandés au client, et récents.
   * À la connexion, une fiche peut porter cent avis anciens sans réponse : cent
   * e-mails d'un coup feraient fuir le client. Il les demande un par un.
   */
  listPendingReviews(profileId: string): Promise<ReviewRecord[]>;
  getReviewById(reviewId: string): Promise<ReviewRecord | null>;
  getProfileById(profileId: string): Promise<GoogleProfileRecord | null>;
  getCompanyForProfile(profileId: string): Promise<CompanyRecord | null>;
  /** Publication effective : le brouillon devient la réponse en ligne. */
  saveReviewReply(reviewId: string, replyText: string): Promise<void>;
  /**
   * Enregistre une proposition SANS la publier : le statut reste `pending`.
   * C'est le chemin des avis négatifs, où l'artisan valide avant mise en ligne.
   */
  saveReviewDraft(reviewId: string, draft: string): Promise<void>;
  // --- Avis saisis à la main, tant que Google ne nous les donne pas.
  /** `null` si le même avis (auteur, note, texte) est déjà enregistré. */
  creerAvis(input: {
    profileId: string;
    reviewerName: string | null;
    rating: 1 | 2 | 3 | 4 | 5;
    comment: string | null;
    draft: string;
  }): Promise<ReviewRecord | null>;
  noterDemandeAccord(reviewId: string): Promise<void>;
  /**
   * Le OK (avec le texte exact) ou le refus du client. `false` si l'accord est
   * déjà donné ou la réponse déjà en ligne : un texte accepté ne change plus.
   */
  deciderReponse(reviewId: string, decision: { accord: boolean; texte?: string }): Promise<boolean>;
  /** Avis en attente du client, ou acceptés et à publier. Tous clients confondus. */
  listerAvisSuivis(limite?: number): Promise<ReviewRecord[]>;
  majGestionnaire(profileId: string, actif: boolean): Promise<void>;

  // --- Compte Google connecté par le client.
  /** `false` si cet établissement est déjà relié à un autre de nos clients. */
  relierFicheGoogle(input: {
    profileId: string;
    compte: string;
    locationId: string;
    refreshTokenEnc: string;
  }): Promise<boolean>;
  /** Efface l'accès ET les avis lus chez Google. Ceux collés à la main restent. */
  delierFicheGoogle(profileId: string): Promise<void>;
  getConnexionGoogle(profileId: string): Promise<ConnexionGoogle | null>;
  noterAccesCoupe(profileId: string): Promise<void>;
  /** Fiches à lire maintenant. Leur prochain passage est repoussé AVANT la lecture. */
  reserverLecturesGoogle(prochaine: Date, limite: number): Promise<string[]>;
  /** `vus` : tous les avis lus, même inchangés. C'est ce qui permet de les garder. */
  enregistrerLecture(profileId: string, fusion: Fusion, vus: string[]): Promise<void>;
  effacerAvisNonRelus(avant: Date): Promise<number>;
  /** Acceptées par le client, pas encore remises à Google. */
  listerReponsesAEnvoyer(limite: number): Promise<ReviewRecord[]>;
  noterReponseEnvoyee(reviewId: string, etat: EtatReponse): Promise<void>;

  // --- Fiche Google préparée par nous, une fois, dès le premier mois payé.
  /** `true` la première fois seulement : c'est ce qui évite un second e-mail. */
  ouvrirPreparationFiche(companyId: string): Promise<boolean>;
  getPreparationFiche(companyId: string): Promise<PreparationFiche | null>;
  /** La plus ancienne en premier : c'est le client qui attend depuis longtemps. */
  listerPreparationsFiche(): Promise<PreparationFiche[]>;
  /** `false` si la fiche est déjà en ligne, ou jamais ouverte. */
  noterInfosFiche(companyId: string, infos: InfosFiche): Promise<boolean>;
  /** `true` la première fois seulement. */
  marquerFichePrete(companyId: string): Promise<boolean>;
  // --- Liens magiques (connexion sans mot de passe).
  saveMagicLink(record: MagicLinkRecord): Promise<void>;
  /**
   * Teste ET marque comme utilisé en UNE SEULE opération, puis renvoie
   * l'enregistrement tel qu'il était avant.
   *
   * L'atomicité n'est pas un raffinement : les prévisualiseurs de lien (Gmail,
   * WhatsApp, Outlook) ouvrent les URL avant l'utilisateur, et une vérification
   * en deux temps laisserait passer deux consommations du même jeton. En SQL,
   * c'est un `UPDATE … WHERE token_hash = $1 AND used_at IS NULL RETURNING *`.
   *
   * Renvoie `null` si le jeton est inconnu ; renvoie l'enregistrement avec son
   * `usedAt` d'origine s'il était déjà consommé, pour que l'appelant puisse
   * distinguer les cas.
   */
  consumeMagicLink(tokenHash: string, now?: number): Promise<MagicLinkRecord | null>;

  // --- Paiement.
  /**
   * Enregistre un événement Stripe comme traité.
   *
   * Renvoie `false` s'il l'était déjà. Stripe rejoue un webhook jusqu'à trois
   * jours tant qu'il ne reçoit pas de 200 : sans ce verrou, un même paiement
   * activerait deux abonnements et enverrait deux e-mails.
   */
  marquerEvenementStripe(id: string, type: string): Promise<boolean>;
  /** Passe l'abonnement d'un utilisateur dans un nouvel état. */
  majAbonnement(input: {
    userId: string;
    statut: "active" | "past_due" | "canceled";
    stripeCustomerId?: string | null;
    stripeSubscriptionId?: string | null;
    planId?: string | null;
    /** Va avec `planId`. Absente, la formule est au mois. */
    periode?: Periode;
  }): Promise<void>;
  /** Impayés dont le délai est passé, et dont l'arrêt n'a pas été annoncé. */
  listerArretsASignaler(maintenant?: Date): Promise<CompanyRecord[]>;
  /** `true` la première fois seulement, jusqu'au prochain paiement. */
  marquerArretSignale(companyId: string): Promise<boolean>;

  // --- Demandes d'avis après intervention.
  /**
   * Ce numéro a-t-il demandé à ne plus être sollicité ?
   *
   * Le registre est GLOBAL, pas par artisan : un client qui répond STOP ne
   * s'attend pas à devoir le répéter au prochain plombier. C'est aussi ce
   * qu'exige la LCD, qui vise le destinataire et non l'expéditeur.
   */
  estDesabonne(phone: string): Promise<boolean>;

  // --- Programme de corrections. Voir migration 038.
  /** Ce que le client a coché, lui seul pouvant le vérifier. */
  tachesFaites(profileId: string): Promise<{ tache: string; faiteLe: Date }[]>;
  /** Coche ou décoche. Recocher garde la première date. */
  cocherTache(profileId: string, tache: string, faite: boolean): Promise<void>;
  /** Demandes d'avis parties depuis cette date, pour cette fiche. */
  compterDemandesAvis(profileId: string, depuis: Date): Promise<number>;

  /** Date du dernier SMS de demande d'avis envoyé à ce numéro pour cette fiche. */
  dernierEnvoiAvis(profileId: string, phone: string): Promise<Date | null>;

  /**
   * Trace une demande d'avis, envoyée ou échouée.
   *
   * Enregistrée dans les DEUX cas : la trace sert à prouver la non-sélection
   * exigée par Google — on a sollicité tout le monde, pas seulement les clients
   * contents — et un échec effacé fausserait cette preuve.
   */
  enregistrerDemandeAvis(input: {
    profileId: string;
    clientPhone: string;
    clientName?: string | null;
    statut: "sent" | "failed";
    motifEchec?: string | null;
  }): Promise<void>;

  /** Inscrit un numéro au registre de désabonnement. Idempotent. */
  enregistrerDesabonnement(phone: string, motif?: string): Promise<void>;

  // --- Facturation.
  /**
   * Émet une facture et lui attribue son numéro, en UNE opération atomique.
   *
   * Deux paiements simultanés ne doivent jamais obtenir le même numéro : un
   * `SELECT max()+1` suivi d'un `INSERT` le permettrait, et une série avec
   * doublon est un problème comptable, pas un détail.
   *
   * Renvoie la facture existante si ce paiement Stripe a déjà été facturé —
   * un webhook rejoué ne doit pas produire un second document.
   */
  creerFacture(input: {
    userId: string;
    clientNom: string;
    clientEmail: string | null;
    designation: string;
    montantCentimes: number;
    devise: string;
    tvaIde: string | null;
    stripeSessionId: string | null;
  }): Promise<FactureRecord>;

  /** Horodate la transmission au client. Une facture non transmise est retrouvable. */
  marquerFactureEnvoyee(numero: string): Promise<void>;

  // --- Console d'administration (lecture seule).
  /**
   * Chiffres d'ensemble du service.
   *
   * AUCUNE DONNÉE PERSONNELLE ICI : des comptages, pas des lignes. Une console
   * d'administration qui déverse la table `users` devient, le jour d'une
   * intrusion, la fuite elle-même. Ce dont l'exploitant a besoin au quotidien —
   * combien de comptes, combien d'abonnements actifs, combien de SMS
   * consommés — se lit très bien en agrégat.
   */
  statistiquesAdmin(): Promise<StatistiquesAdmin>;

  // --- Répertoire clients.
  /**
   * Les personnes que cet artisan a servies, un numéro par ligne.
   *
   * Reconstruit à partir des rendez-vous et des demandes d'avis déjà envoyées :
   * il n'existe PAS de table « clients », et c'est délibéré. Tenir un fichier
   * clients créerait une base de données personnelles à protéger, déclarer et
   * purger, pour une valeur que ces deux sources donnent déjà.
   *
   * Le numéro sert de clé : c'est la seule donnée toujours présente.
   */
  listerClients(profileId: string, limite?: number): Promise<ClientRecord[]>;

  /**
   * Démarre l'essai au rattachement de la PREMIÈRE fiche.
   *
   * Tant qu'aucune fiche n'est rattachée, le produit ne fait rien pour
   * l'artisan : ni avis, ni position, ni rapport. Faire courir ses quatorze
   * jours pendant cette attente revient à les lui prendre.
   *
   * Ne s'applique qu'une fois — sans quoi débrancher puis rebrancher sa fiche
   * prolongerait l'essai indéfiniment. Renvoie la nouvelle date de fin, ou
   * `null` si l'essai avait déjà démarré ou si le compte n'est plus en essai.
   */
  demarrerEssaiSiPremiereFiche(companyId: string, fin: Date): Promise<Date | null>;

  // --- Rappel de fin d'essai.
  /**
   * Essais qui expirent dans moins de 24 h et dont le rappel n'est pas parti.
   *
   * Le filtre sur `trial_reminder_sent_at` est INDISPENSABLE : le planificateur
   * passe toutes les cinq minutes, et sans lui le rappel repartirait à chaque
   * tour pendant vingt-quatre heures — près de 300 SMS par artisan.
   */
  listerEssaisARappeler(maintenant?: Date): Promise<EssaiARappeler[]>;

  /** Horodate l'envoi du rappel. Sert de verrou et de trace. */
  marquerRappelEssai(companyId: string): Promise<void>;

  // --- Suivi de position (Geo-Grid) -----------------------------------------
  /**
   * Mots-clés dont le relevé est dû, les plus anciens d'abord.
   *
   * Ne renvoie que les fiches exploitables : sans `place_id`, impossible de
   * reconnaître l'artisan dans les résultats ; sans coordonnées, impossible de
   * construire la grille. Une fiche incomplète serait scannée pour rien, à
   * chaque passage, indéfiniment.
   */
  listerMotsClesARelever(avant: Date, limite?: number): Promise<MotCleARelever[]>;

  /** Ajoute un mot-clé au suivi. Sans effet s'il y figure déjà. */
  creerMotCleSuivi(googleProfileId: string, motCle: string): Promise<void>;

  /**
   * Enregistre un relevé et horodate le mot-clé, dans la même opération.
   *
   * Les deux ensemble ou aucun : un relevé écrit sans horodatage serait
   * refait au passage suivant, et un horodatage sans relevé ferait croire à un
   * suivi qui n'a rien produit.
   */
  enregistrerReleve(input: {
    googleProfileId: string;
    motCle: string;
    points: unknown;
  }): Promise<void>;

  /** Mots-clés suivis par cette fiche, le plus ancien d'abord : c'est le principal. */
  listerMotsClesSuivis(googleProfileId: string): Promise<MotCleSuiviRecord[]>;

  /** Cesse de suivre un mot-clé. Les relevés déjà faits restent en base. */
  retirerMotCleSuivi(googleProfileId: string, motCle: string): Promise<void>;

  /** Relevés de cette fiche depuis une date, le plus récent d'abord. */
  listerReleves(googleProfileId: string, depuis: Date): Promise<ReleveRecord[]>;

  // --- Visibilité IA. Voir migration 037.
  /**
   * Réserve les fiches dont le relevé est dû, et repousse leur échéance à
   * `relance` dans la même opération. Chaque question est payée : une panne de
   * l'IA ne doit pas être refacturée à chaque passage du planificateur.
   */
  prendreFichesVisibiliteIa(input: {
    planIds: string[];
    maintenant: Date;
    relance: Date;
    limite: number;
  }): Promise<FichePourVisibiliteIa[]>;

  /** Enregistre les réponses d'un passage et fixe le suivant. Liste vide permise. */
  enregistrerVisibiliteIa(input: {
    googleProfileId: string;
    reponses: { question: string; citee: boolean }[];
    le: Date;
    prochaine: Date;
  }): Promise<void>;

  /** Questions posées depuis une date, les plus récentes d'abord. */
  listerVisibiliteIa(googleProfileId: string, depuis: Date): Promise<QuestionIaRecord[]>;

  // --- Demandes d'avis automatiques. Voir migration 031.
  /**
   * Inscrit une demande à envoyer plus tard. `false` si ce numéro en attend déjà
   * une : c'est l'index unique qui tranche, pas une lecture préalable.
   */
  programmerDemandeAvis(input: {
    profileId: string;
    clientPhone: string;
    clientName: string | null;
    prevueLe: Date;
  }): Promise<boolean>;

  /**
   * Prend les demandes échues ET les retire de l'attente, dans la même opération.
   *
   * AU PLUS UNE FOIS : la ligne passe en « failed — envoi interrompu » avant
   * l'envoi, puis en « sent » après. Si le serveur s'arrête entre les deux, le
   * client ne reçoit rien plutôt que deux fois le même SMS.
   */
  prendreDemandesAvisDues(maintenant: Date, limite?: number): Promise<DemandeAvisDue[]>;

  /** Inscrit l'issue d'une demande prise par `prendreDemandesAvisDues`. */
  conclureDemandeAvis(
    id: string,
    statut: "sent" | "failed" | "skipped",
    motif?: string | null,
  ): Promise<void>;

  /** Interrupteur de l'envoi automatique. Vaut pour tous les clients ou aucun. */
  majAvisAutomatique(profileId: string, actif: boolean): Promise<void>;

  // --- Plafond mensuel de SMS.
  /** SMS déjà envoyés ce mois-ci par cette entreprise, tous types confondus. */
  compterSmsDuMois(companyId: string): Promise<number>;

  /** Incrémente le compteur du mois. Appelé APRÈS un envoi réussi. */
  incrementerSmsDuMois(companyId: string): Promise<void>;

  // --- Posts vidéo. Voir db/migrations/030_posts_video.sql.
  /** Fiches éligibles à un post vidéo, avec le palier qui fixe la cadence. */
  listerFichesPourVideo(): Promise<FichePourVideo[]>;

  /**
   * Réserve la vidéo de cette période, ou renvoie `null` si elle existe déjà.
   *
   * L'INSERT EST LE VERROU. La contrainte d'unicité (google_profile_id,
   * period_key) fait que deux planificateurs concurrents ne peuvent pas
   * réserver la même période : le second reçoit `null` et passe son chemin.
   * Une vidéo coûte 2,25 $ — on ne se fie pas à un SELECT préalable, qui
   * laisserait une fenêtre entre la lecture et l'écriture.
   */
  reserverPostVideo(googleProfileId: string, clePeriode: string): Promise<string | null>;

  /** La génération a abouti : on enregistre le résultat ET son coût. */
  marquerVideoGeneree(
    id: string,
    input: { personnage: string; script: string; videoUrl: string; coutUsd: number },
  ): Promise<void>;

  /** La génération a échoué. Le motif est conservé : il se lit, il ne se devine pas. */
  marquerVideoEchouee(id: string, motif: string): Promise<void>;

  /**
   * Rend la période au client : la ligne est SUPPRIMÉE, pas marquée.
   *
   * Réservée aux échecs de configuration — solde vide, clé révoquée — qui
   * surviennent avant tout appel facturable. Marquer `failed` consommerait la
   * période définitivement, et le client n'aurait jamais sa vidéo du mois.
   */
  libererPostVideo(id: string): Promise<void>;

  /**
   * Dépense fal.ai du mois en cours, en dollars.
   *
   * Somme réelle des `cost_usd` enregistrés, pas une estimation : c'est elle
   * qui déclenche l'alerte de solde. Voir lib/server/video/alerte.ts — fal
   * n'expose son solde qu'à une clé de portée ADMIN, qu'on ne veut pas poser
   * sur un serveur de production.
   */
  coutVideoDuMois(): Promise<number>;

  // --- Publications Google.
  /** Brouillons et publications d'une fiche, la plus récente d'abord. */
  listerPosts(profileId: string, limite?: number): Promise<PostRecord[]>;

  /** Enregistre un brouillon généré. Il n'est jamais publié sans action. */
  creerPost(input: {
    profileId: string;
    content: string;
    topicTag: string | null;
    scheduledAt: Date;
  }): Promise<PostRecord>;

  /** Remplace le texte d'un brouillon — le bouton « Régénérer ». */
  majPost(input: {
    postId: string;
    profileId: string;
    content: string;
  }): Promise<void>;

  // --- Assistant du site de l'artisan.
  /**
   * Réglages associés à une clé de widget.
   *
   * La clé est publique — elle vit dans le code d'un site tiers. C'est
   * `allowedOrigins` qui protège, pas le secret de la clé : la recherche par clé
   * n'accorde donc rien à elle seule.
   */
  findAssistantSettings(widgetKey: string): Promise<AssistantSettingsRecord | null>;

  /**
   * Crée les réglages de l'assistant d'une fiche, s'ils n'existent pas.
   *
   * Idempotent : appelée à chaque rattachement OAuth, y compris lors d'une
   * reconnexion. Regénérer la clé casserait le widget déjà collé sur le site de
   * l'artisan, sans qu'il comprenne pourquoi.
   *
   * L'assistant naît DÉSACTIVÉ et sans origine autorisée : tant que l'artisan
   * n'a pas déclaré son domaine, aucune requête ne peut consommer son budget.
   */
  creerReglagesAssistant(profileId: string): Promise<AssistantSettingsRecord>;

  /** Réglages d'une fiche appartenant à cet utilisateur, ou `null`. */
  findAssistantSettingsForUser(
    userId: string,
    profileId: string,
  ): Promise<AssistantSettingsRecord | null>;

  /** Met à jour ce que l'artisan contrôle : domaines, activation, base de connaissances. */
  majReglagesAssistant(input: {
    profileId: string;
    allowedOrigins?: string[];
    faqContext?: string | null;
    isActive?: boolean;
  }): Promise<void>;

  /** Garde le texte public du site de l'entreprise. Remplace le précédent. */
  majSiteAssistant(input: {
    profileId: string;
    url: string;
    texte: string;
    pages: number;
  }): Promise<void>;

  /** Questions-réponses d'une fiche : celles à compléter d'abord, les plus posées en tête. */
  listerFaqAssistant(profileId: string): Promise<FaqAssistantRecord[]>;

  /**
   * Écrit une réponse. Sans `id`, crée la question — ou complète celle qui
   * existe déjà sous le même texte.
   */
  enregistrerFaqAssistant(input: {
    profileId: string;
    id?: string | null;
    question: string;
    reponse: string;
  }): Promise<void>;

  supprimerFaqAssistant(profileId: string, id: string): Promise<void>;

  /**
   * Note une question restée sans réponse. Déjà connue, elle compte une fois de
   * plus. Au-delà de `max` questions en attente, les nouvelles sont ignorées :
   * un plaisantin ne doit pas pouvoir remplir l'écran de l'artisan.
   */
  noterQuestionOuverte(profileId: string, question: string, max: number): Promise<void>;

  /** Messages déjà consommés aujourd'hui par cette fiche. */
  compterMessagesAssistant(profileId: string): Promise<number>;

  /** Incrémente le compteur du jour. Appelé après acceptation, jamais avant. */
  incrementerMessagesAssistant(profileId: string): Promise<void>;

  /**
   * Rendez-vous d'une fiche, le plus proche d'abord.
   *
   * Ils étaient ÉCRITS et jamais relus : l'artisan recevait un SMS et, s'il le
   * perdait, le rendez-vous était perdu avec — exactement le problème du bout
   * de papier que l'assistant devait faire disparaître.
   */
  listerRendezVous(profileId: string, limite?: number): Promise<RendezVousRecord[]>;

  /**
   * Passe un rendez-vous en « honoré » ou « annulé ».
   *
   * `honored` et non `done` : c'est le vocabulaire imposé par la contrainte de
   * la migration 016. Aligner le code sur la base plutôt que l'inverse évite
   * une migration dont le seul objet serait un synonyme.
   */
  majStatutRendezVous(input: {
    rendezVousId: string;
    profileId: string;
    statut: "honored" | "canceled";
  }): Promise<void>;

  /**
   * Enregistre une demande de rendez-vous. `false` si la même — même numéro,
   * même heure — attend déjà : l'assistant relit toute la conversation à chaque
   * message et retrouve donc la demande plusieurs fois.
   */
  creerRendezVous(input: {
    profileId: string;
    clientName: string;
    clientPhone: string;
    clientEmail?: string | null;
    requestedAt: Date;
    details?: string | null;
  }): Promise<boolean>;

  /** Fiches à qui envoyer le rapport hebdomadaire, avec leurs chiffres. */
  listWeeklyStats(): Promise<WeeklyStatsRecord[]>;
  /**
   * Réglages de marque blanche associés à un domaine personnalisé.
   * Renvoie `null` pour le domaine principal ou un domaine inconnu — c'est le
   * cas nominal, pas une erreur.
   */
  findAgencyByDomain(domain: string): Promise<AgencyBrandingRecord | null>;
}

// --------------------------------------------------------------------------
// Implémentation en mémoire — remplacée par Prisma quand la base existera.
// --------------------------------------------------------------------------

const users = new Map<string, UserRecord>();
const companies = new Map<string, CompanyRecord>();
const profiles = new Map<string, GoogleProfileRecord>();
const reviews = new Map<string, ReviewRecord>();
const avisLusLe = new Map<string, Date>();
const connexions = new Map<
  string,
  { compte: string; refreshTokenEnc: string; due: Date | null }
>();
const magicLinks = new Map<string, MagicLinkRecord>();
const evenementsStripe = new Set<string>();
const demandesAvis: {
  profileId: string;
  clientPhone: string;
  clientName: string | null;
  statut: "sent" | "failed";
  envoyeeA: Date;
}[] = [];
/** Demandes programmées : le double de `review_requests` avec un `due_at`. */
const demandesProgrammees: (DemandeAvisDue & {
  prevueLe: Date;
  statut: "pending" | "sent" | "failed" | "skipped";
  motif: string | null;
  concluLe: Date | null;
})[] = [];
const desabonnes = new Set<string>();
const factures = new Map<string, FactureRecord>();
const compteursFacture = new Map<number, number>();
const sessionsFacturees = new Map<string, string>();
const reglagesAssistant = new Map<string, AssistantSettingsRecord>();
const usageAssistant = new Map<string, number>();
const faqAssistant = new Map<string, FaqAssistantRecord & { profileId: string }>();
const rendezVous = new Map<string, RendezVousRecord>();
const posts = new Map<string, PostRecord>();
const tachesCochees = new Map<string, { profileId: string; tache: string; faiteLe: Date }>();
const usageSms = new Map<string, number>();
/**
 * Posts vidéo, clés par `profil:période`.
 *
 * Ce Map tient le rôle que la contrainte d'unicité tient en base : il est ce
 * qui empêche de produire — donc de payer — deux fois la même vidéo.
 */
const postsVideo = new Map<string, Record<string, unknown> & { id: string }>();
/** Mots-cles suivis, cle = `${profileId}:${motCle}`. */
const motsClesSuivis = new Map<string, { profileId: string; motCle: string; dernierReleve: Date | null }>();
const releves: { profileId: string; motCle: string; points: unknown; le: Date }[] = [];
const questionsIaPosees: (QuestionIaRecord & { profileId: string })[] = [];
const visibiliteIaDue = new Map<string, Date>();
const rappelsEssai = new Set<string>();
const agencies = new Map<string, AgencyBrandingRecord & { userId: string }>();
const preparations = new Map<
  string,
  Pick<PreparationFiche, "demandeeLe" | "infos" | "infosLe" | "preteLe">
>();
let seeded = false;

/** Normalise une adresse : la casse ne doit pas créer deux comptes distincts. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Les comptes de démonstration doivent-ils exister ?
 *
 * NON EN PRODUCTION, ET C'EST UNE RÈGLE DE SÉCURITÉ, PAS UNE PRÉFÉRENCE.
 *
 * Ces comptes ont un mot de passe écrit en clair dans ce fichier, versionné et
 * lisible par quiconque accède au dépôt. Les laisser vivre sur le serveur de
 * production ouvre le tableau de bord — fiches, avis, réglages — à toute
 * personne qui a lu le code. Constaté en production le 30 août 2026 : la route
 * de connexion répondait 200 sur demo@mapartisan.ch.
 *
 * `DEMO_DATA=1` permet de les réactiver délibérément, par exemple sur un
 * environnement de démonstration commerciale distinct.
 */
function demoAutorisee(): boolean {
  if (process.env.DEMO_DATA === "1") return true;
  return process.env.NODE_ENV !== "production";
}

async function seed() {
  if (seeded) return;
  seeded = true;
  if (!demoAutorisee()) return;
  const u: UserRecord = {
    id: "u-001",
    email: "demo@mapartisan.ch",
    passwordHash: await hashPassword("demonstration-2026"),
    role: "artisan",
    phoneNumber: "+41791234567",
  };
  users.set(u.id, u);
  companies.set("c-001", {
    id: "c-001",
    userId: u.id,
    companyName: "Dupont Plomberie",
    tradeType: "plombier",
    planId: "professionnel",
    country: "CH",
    planAmount: 149,
    periode: "mois",
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    subscriptionStatus: "active",
    paymentFailedAt: null,
    gracePeriodEndsAt: null,
    canceledAt: null,
    arretSignaleLe: null,
    // Entreprises de démonstration : abonnées, donc hors essai.
    trialEndsAt: null,
    trialStartedAt: null,
  });
  profiles.set("g-001", {
    id: "g-001",
    companyId: "c-001",
      googleLocationId: "locations/demo-c-001",
      placeId: "ChIJ_demo_c001",
    businessName: "Dupont Plomberie",
    city: "Lyon",
    aiAutoReply: true,
    googleAccessTokenEnc: null,
    latitude: 46.2312,
    longitude: 7.3589,
    bestPosition: 2,
    previousPosition: 4,
    callsGenerated: 14,
    directionsGenerated: 4,
    avisAutomatique: true,
  });
  // Un second locataire, présent uniquement pour que les tests d'isolation
  // aient quelque chose à ne PAS pouvoir atteindre.
  const other: UserRecord = {
    id: "u-002",
    email: "autre@exemple.ch",
    passwordHash: await hashPassword("autre-compte-2026"),
    role: "artisan",
    phoneNumber: null, // sans mobile : doit être ignoré par le rapport
  };
  users.set(other.id, other);
  companies.set("c-002", {
    id: "c-002",
    userId: other.id,
    companyName: "Autre Plomberie",
    tradeType: "plombier",
    planId: "professionnel",
    country: "CH",
    planAmount: 149,
    periode: "mois",
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    subscriptionStatus: "active",
    paymentFailedAt: null,
    gracePeriodEndsAt: null,
    canceledAt: null,
    arretSignaleLe: null,
    // Entreprises de démonstration : abonnées, donc hors essai.
    trialEndsAt: null,
    trialStartedAt: null,
  });
  profiles.set("g-002", {
    id: "g-002",
    companyId: "c-002",
      googleLocationId: "locations/demo-c-002",
      placeId: "ChIJ_demo_c002",
    businessName: "Autre Plomberie",
    city: "Genève",
    aiAutoReply: false,
    googleAccessTokenEnc: null,
    latitude: 46.2044,
    longitude: 6.1432,
    bestPosition: 7,
    previousPosition: null,
    callsGenerated: 3,
    directionsGenerated: 1,
    avisAutomatique: true,
  });

  // Une agence en marque blanche, pour que les tests aient un cas réel.
  const agence: UserRecord = {
    id: "u-003",
    email: "contact@monagence.ch",
    passwordHash: await hashPassword("agence-demo-2026"),
    role: "agency",
    phoneNumber: "+41780000000",
  };
  users.set(agence.id, agence);
  agencies.set("seo.monagence.ch", {
    userId: agence.id,
    customDomain: "seo.monagence.ch",
    brandName: "MonAgence SEO",
    logoUrl: "https://monagence.ch/logo.svg",
    primaryColor: "#8B1E3F",
    supportEmail: "support@monagence.ch",
  });
  companies.set("c-003", {
    id: "c-003",
    userId: agence.id,
    companyName: "Bornand Electricite",
    tradeType: "electricien",
    planId: "professionnel",
    country: "CH",
    planAmount: 149,
    periode: "mois",
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    subscriptionStatus: "active",
    paymentFailedAt: null,
    gracePeriodEndsAt: null,
    canceledAt: null,
    arretSignaleLe: null,
    // Entreprises de démonstration : abonnées, donc hors essai.
    trialEndsAt: null,
    trialStartedAt: null,
  });
  profiles.set("g-003", {
    id: "g-003",
    companyId: "c-003",
      googleLocationId: "locations/demo-c-003",
      placeId: "ChIJ_demo_c003",
    businessName: "Bornand Electricite",
    city: "Lausanne",
    aiAutoReply: true,
    googleAccessTokenEnc: null,
    latitude: 46.5197,
    longitude: 6.6323,
    bestPosition: 5,
    previousPosition: 9,
    callsGenerated: 6,
    directionsGenerated: 2,
    avisAutomatique: true,
  });

  reviews.set("r-001", {
    id: "r-001",
    googleProfileId: "g-001",
    googleReviewId: "gr-001",
    reviewerName: "Camille R.",
    rating: 2,
    comment: "Devis final plus élevé que ce qui avait été annoncé au téléphone.",
    aiReplyDraft: null,
    replyText: null,
    status: "pending",
  });
  // Avis positif sur la meme fiche que r-001 : c'est lui qui emprunte le
  // chemin de la publication automatique. Avoir les deux notes sur g-001 est
  // volontaire — c'est ce qui rend visible, dans les tests, que la separation
  // se fait bien sur la note et non sur la fiche.
  reviews.set("r-003", {
    id: "r-003",
    googleProfileId: "g-001",
    googleReviewId: "gr-003",
    reviewerName: "Sophie L.",
    rating: 5,
    comment: "Intervention rapide et propre, je recommande.",
    aiReplyDraft: null,
    replyText: null,
    status: "pending",
  });
  // Avis « etoiles seules » : Google autorise la note sans texte, et ce cas
  // n'est pas marginal. Le garder dans les donnees de depart evite qu'une
  // regression le fasse disparaitre des chemins testes.
  reviews.set("r-004", {
    id: "r-004",
    googleProfileId: "g-001",
    googleReviewId: "gr-004",
    reviewerName: null,
    rating: 5,
    comment: null,
    aiReplyDraft: null,
    replyText: null,
    status: "pending",
  });
  reviews.set("r-002", {
    id: "r-002",
    googleProfileId: "g-002", // aiAutoReply désactivé — le worker doit l'ignorer
    googleReviewId: "gr-002",
    reviewerName: "Marc T.",
    rating: 5,
    comment: "Parfait, comme d'habitude.",
    aiReplyDraft: null,
    replyText: null,
    status: "pending",
  });
}

export const memoryRepo: Repo = {
  async findUserByEmail(email) {
    await seed();
    const n = normalizeEmail(email);
    for (const u of users.values()) if (u.email === n) return u;
    return null;
  },

  async findUserById(id) {
    await seed();
    return users.get(id) ?? null;
  },

  async createUser(email, password) {
    await seed();
    const n = normalizeEmail(email);
    for (const u of users.values()) {
      if (u.email === n) throw new Error("EMAIL_DEJA_UTILISE");
    }
    const user: UserRecord = {
      id: `u-${crypto.randomUUID()}`,
      email: n,
      passwordHash: await hashPassword(password),
      role: "artisan",
      phoneNumber: null,
    };
    users.set(user.id, user);
    return user;
  },

  async setUserPhone(userId, phoneNumber) {
    await seed();
    const u = users.get(userId);
    if (!u) throw new Error(`Utilisateur introuvable : ${userId}`);
    u.phoneNumber = phoneNumber;
  },
  async createCompany(input) {
    await seed();
    const c: CompanyRecord = {
      id: crypto.randomUUID(),
      userId: input.userId,
      companyName: input.companyName,
      tradeType: input.tradeType,
      planId: "basique",
      country: input.country,
      // Un compte neuf naît en essai, au tarif du palier d'entrée. Le webhook
      // Stripe le fera passer en `active` au premier paiement encaissé.
      planAmount: 49,
      periode: "mois",
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      subscriptionStatus: "trialing",
      paymentFailedAt: null,
      gracePeriodEndsAt: null,
      canceledAt: null,
      arretSignaleLe: null,
      // NULL : l'essai démarre au rattachement de la fiche, pas ici. Voir
      // pgRepo.createCompany — le double doit refuser ce que la base refuse.
      trialEndsAt: null,
      trialStartedAt: null,
    };
    companies.set(c.id, c);
    return c;
  },
  async findCompanyForUser(userId) {
    await seed();
    // Une copie, comme une ligne lue en base : l'appelant compare avant et après.
    const c = [...companies.values()].find((x) => x.userId === userId);
    return c ? { ...c } : null;
  },

  async upsertGoogleProfile(input) {
    await seed();
    const existante =
      [...profiles.values()].find((p) => p.googleLocationId === input.googleLocationId) ??
      // Même reprise que pgRepo : une fiche retrouvée par nom et ville reçoit
      // l'accès Google au lieu d'être doublée.
      [...profiles.values()].find(
        (p) =>
          p.companyId === input.companyId &&
          p.googleLocationId === idSansAcces(input.companyId) &&
          input.placeId !== null &&
          p.placeId === input.placeId,
      );
    const fiche: GoogleProfileRecord = {
      id: existante?.id ?? `g-${crypto.randomUUID()}`,
      companyId: input.companyId,
      googleLocationId: input.googleLocationId,
      placeId: input.placeId ?? existante?.placeId ?? null,
      businessName: input.businessName,
      city: input.city ?? "",
      aiAutoReply: existante?.aiAutoReply ?? true,
      googleAccessTokenEnc: input.accessTokenEnc,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      // Chiffres dérivés : ils viennent des relevés, pas de la connexion.
      bestPosition: existante?.bestPosition ?? null,
      previousPosition: existante?.previousPosition ?? null,
      callsGenerated: existante?.callsGenerated ?? 0,
      directionsGenerated: existante?.directionsGenerated ?? 0,
      avisAutomatique: existante?.avisAutomatique ?? true,
      creeLe: existante?.creeLe ?? new Date(),
    };
    profiles.set(fiche.id, fiche);
    return fiche;
  },

  async listProfilesForUser(userId) {
    await seed();
    const owned = new Set(
      [...companies.values()].filter((c) => c.userId === userId).map((c) => c.id),
    );
    return [...profiles.values()].filter((p) => owned.has(p.companyId));
  },

  async countProfilesForUser(userId) {
    await seed();
    return (await memoryRepo.listProfilesForUser(userId)).length;
  },
  async findProfileForUser(userId, profileId) {
    await seed();
    const p = profiles.get(profileId);
    if (!p) return null;
    const company = companies.get(p.companyId);
    // La jointure sur le propriétaire fait partie de la lecture. Charger la
    // fiche puis comparer dans l'appelant serait la même chose « en apparence »,
    // mais laisserait à chaque route la responsabilité de ne pas l'oublier.
    if (!company || company.userId !== userId) return null;
    return p;
  },

  async listProfilesWithAutoReplyEnabled() {
    await seed();
    return [...profiles.values()].filter((p) => p.aiAutoReply);
  },

  async listReviewsForProfile(profileId, limite = 50) {
    await seed();
    return [...reviews.values()]
      .filter((r) => r.googleProfileId === profileId && !r.disparuLe)
      .slice(0, limite);
  },

  async listerAvisDisparus(profileId) {
    return [...reviews.values()]
      .filter((r) => r.googleProfileId === profileId && r.disparuLe)
      .sort((a, b) => b.disparuLe!.getTime() - a.disparuLe!.getTime());
  },

  async noterDisparitionsAnnoncees(reviewIds) {
    for (const id of reviewIds) Object.assign(reviews.get(id) ?? {}, { disparuAnnonceLe: new Date() });
  },

  async creerAvis(input) {
    await seed();
    const deja = [...reviews.values()].some(
      (r) =>
        r.googleProfileId === input.profileId &&
        r.rating === input.rating &&
        r.reviewerName === input.reviewerName &&
        r.comment === input.comment,
    );
    if (deja) return null;
    const id = crypto.randomUUID();
    const r: ReviewRecord = {
      id,
      googleProfileId: input.profileId,
      googleReviewId: PREFIXE_AVIS_SAISI + id,
      reviewerName: input.reviewerName,
      rating: input.rating,
      comment: input.comment,
      aiReplyDraft: input.draft,
      replyText: null,
      status: "pending",
    };
    reviews.set(id, r);
    return r;
  },

  async noterDemandeAccord(reviewId) {
    const r = reviews.get(reviewId);
    if (r) r.demandeLe = new Date();
  },

  async deciderReponse(reviewId, { accord, texte }) {
    const r = reviews.get(reviewId);
    if (!r || r.status === "approved" || r.accordLe || r.disparuLe) return false;
    if (accord) {
      r.aiReplyDraft = texte ?? r.aiReplyDraft;
      r.accordLe = new Date();
      r.refusLe = null;
      r.refuseeGoogleLe = null;
    } else {
      r.refusLe = new Date();
    }
    return true;
  },

  async listerAvisSuivis(limite = 200) {
    return [...reviews.values()]
      .filter(
        (r) =>
          r.status !== "approved" && !r.refusLe && !r.envoyeeLe && !r.disparuLe &&
          (r.demandeLe || r.accordLe),
      )
      .slice(0, limite);
  },

  async majGestionnaire(profileId, actif) {
    const p = profiles.get(profileId);
    if (p) p.gestionnaireDepuis = actif ? new Date() : null;
  },

  async relierFicheGoogle({ profileId, compte, locationId, refreshTokenEnc }) {
    const p = profiles.get(profileId);
    if (!p) throw new Error(`Fiche introuvable : ${profileId}`);
    if ([...profiles.values()].some((x) => x.id !== profileId && x.googleLocationId === locationId)) {
      return false;
    }
    Object.assign(p, {
      googleLocationId: locationId,
      googleConnecteLe: p.googleConnecteLe ?? new Date(),
      googleCoupeLe: null,
    });
    connexions.set(profileId, { compte, refreshTokenEnc, due: null });
    return true;
  },

  async delierFicheGoogle(profileId) {
    const p = profiles.get(profileId);
    if (p) {
      const libre = idSansAcces(p.companyId);
      const pris = [...profiles.values()].some((x) => x.googleLocationId === libre);
      Object.assign(p, {
        googleConnecteLe: null, googleAvisLusLe: null, googleCoupeLe: null,
        ...(!pris && { googleLocationId: libre }),
      });
    }
    connexions.delete(profileId);
    for (const r of [...reviews.values()]) {
      if (r.googleProfileId === profileId && deGoogle(r)) reviews.delete(r.id);
    }
  },

  async getConnexionGoogle(profileId) {
    const p = profiles.get(profileId);
    if (!p) return null;
    const c = connexions.get(profileId);
    return {
      compte: c?.compte ?? null,
      locationId: p.googleLocationId,
      refreshTokenEnc: c?.refreshTokenEnc ?? null,
      coupeLe: p.googleCoupeLe ?? null,
    };
  },

  async noterAccesCoupe(profileId) {
    const p = profiles.get(profileId);
    if (p) p.googleCoupeLe ??= new Date();
  },

  async reserverLecturesGoogle(prochaine, limite) {
    const dues = [...connexions.entries()]
      .filter(([id, c]) => !profiles.get(id)?.googleCoupeLe && (!c.due || c.due <= new Date()))
      .slice(0, limite);
    for (const [, c] of dues) c.due = prochaine;
    return dues.map(([id]) => id);
  },

  async enregistrerLecture(profileId, { nouveaux, changes, disparus, perimes }, vus) {
    for (const n of nouveaux) {
      const id = crypto.randomUUID();
      reviews.set(id, { ...n, id, googleProfileId: profileId });
    }
    for (const c of changes) Object.assign(reviews.get(c.id) ?? {}, c);
    const le = new Date();
    for (const id of disparus) Object.assign(reviews.get(id) ?? {}, { disparuLe: le });
    for (const id of perimes) reviews.delete(id);
    for (const r of reviews.values()) if (vus.includes(r.googleReviewId)) avisLusLe.set(r.id, le);
    const p = profiles.get(profileId);
    if (p) p.googleAvisLusLe = le;
  },

  async effacerAvisNonRelus(avant) {
    const vieux = [...reviews.values()].filter((r) => {
      const lu = avisLusLe.get(r.id);
      return deGoogle(r) && lu && lu < avant;
    });
    for (const r of vieux) reviews.delete(r.id);
    return vieux.length;
  },

  async listerReponsesAEnvoyer(limite) {
    return [...reviews.values()]
      .filter(
        (r) =>
          r.accordLe && !r.envoyeeLe && !r.disparuLe && r.status !== "approved" && deGoogle(r) &&
          connexions.has(r.googleProfileId) && !profiles.get(r.googleProfileId)?.googleCoupeLe,
      )
      .slice(0, limite);
  },

  async noterReponseEnvoyee(reviewId, etat) {
    const r = reviews.get(reviewId);
    if (!r) return;
    const le = new Date();
    if (etat === "refusee") {
      Object.assign(r, { accordLe: null, envoyeeLe: null, refuseeGoogleLe: le });
      return;
    }
    Object.assign(r, { envoyeeLe: le, refuseeGoogleLe: null });
    if (etat === "en_ligne") Object.assign(r, { status: "approved", replyText: r.aiReplyDraft });
  },

  async ouvrirPreparationFiche(companyId) {
    if (preparations.has(companyId)) return false;
    preparations.set(companyId, { demandeeLe: new Date(), infos: null, infosLe: null, preteLe: null });
    return true;
  },

  async getPreparationFiche(companyId) {
    const p = preparations.get(companyId);
    const c = companies.get(companyId);
    if (!p || !c) return null;
    const { userId, companyName, planId, subscriptionStatus, trialEndsAt, gracePeriodEndsAt } = c;
    return {
      companyId, userId, companyName, planId, subscriptionStatus, trialEndsAt, gracePeriodEndsAt, ...p,
    };
  },

  async listerPreparationsFiche() {
    const toutes = await Promise.all([...preparations.keys()].map((id) => this.getPreparationFiche(id)));
    return toutes
      .filter((p) => p !== null)
      .sort((a, b) => a.demandeeLe.getTime() - b.demandeeLe.getTime());
  },

  async noterInfosFiche(companyId, infos) {
    const p = preparations.get(companyId);
    if (!p || p.preteLe) return false;
    Object.assign(p, { infos, infosLe: new Date() });
    return true;
  },

  async marquerFichePrete(companyId) {
    const p = preparations.get(companyId);
    if (!p || p.preteLe) return false;
    p.preteLe = new Date();
    return true;
  },

  async listPendingReviews(profileId) {
    await seed();
    const depuis = profiles.get(profileId)?.googleConnecteLe;
    return [...reviews.values()].filter(
      (r) =>
        r.googleProfileId === profileId && r.status === "pending" && !r.disparuLe &&
        !r.googleReviewId.startsWith(PREFIXE_AVIS_SAISI) &&
        !r.demandeLe && !r.accordLe && !r.refusLe &&
        !(depuis && r.avisLe && r.avisLe.getTime() < depuis.getTime() - AVIS_RECENTS_MS),
    );
  },

  async getReviewById(reviewId) {
    await seed();
    return reviews.get(reviewId) ?? null;
  },

  async getProfileById(profileId) {
    await seed();
    return profiles.get(profileId) ?? null;
  },

  async getCompanyForProfile(profileId) {
    await seed();
    const p = profiles.get(profileId);
    if (!p) return null;
    return companies.get(p.companyId) ?? null;
  },

  async saveReviewReply(reviewId, replyText) {
    await seed();
    const r = reviews.get(reviewId);
    if (!r) throw new Error(`Avis introuvable : ${reviewId}`);
    r.aiReplyDraft = replyText;
    r.replyText = replyText;
    r.status = "approved";
  },

  async findAgencyByDomain(domain) {
    await seed();
    return agencies.get(domain) ?? null;
  },

  async saveMagicLink(record) {
    await seed();
    magicLinks.set(record.tokenHash, { ...record });
  },
  async consumeMagicLink(tokenHash, now = Date.now()) {
    await seed();
    const r = magicLinks.get(tokenHash);
    if (!r) return null;
    // Copie de l'état AVANT modification : c'est elle qu'on renvoie, pour que
    // l'appelant voie « déjà utilisé » plutôt que l'état qu'on vient d'écrire.
    const avant = { ...r };
    if (r.usedAt === null) r.usedAt = now;
    return avant;
  },
  async marquerEvenementStripe(id) {
    await seed();
    if (evenementsStripe.has(id)) return false;
    evenementsStripe.add(id);
    return true;
  },
  async majAbonnement(input) {
    await seed();
    /*
     * Cette implémentation ne faisait RIEN : elle se contentait de réussir.
     * Les tests exerçaient donc le flux sans que l'état change, et un test
     * vérifiant qu'un client devenu payant n'est pas replongé en essai
     * échouait — non pas à cause du code de production, mais parce que le
     * dépôt en mémoire ne reflétait pas le vrai.
     *
     * Un double d'essai qui ne se comporte pas comme l'original ne teste rien.
     */
    for (const c of companies.values()) {
      if (c.userId !== input.userId) continue;
      c.subscriptionStatus = input.statut;
      if (input.stripeCustomerId) c.stripeCustomerId = input.stripeCustomerId;
      if (input.stripeSubscriptionId) c.stripeSubscriptionId = input.stripeSubscriptionId;
      const palier = PLANS.find((p) => p.id === input.planId);
      if (palier) {
        const periode = input.periode ?? "mois";
        const planAmount = prixParMoisCentimes(palier, periode) / 100;
        Object.assign(c, { planId: palier.id, periode, planAmount });
      }
      // Mêmes règles que la requête SQL.
      if (input.statut === "active") {
        Object.assign(c, {
          paymentFailedAt: null,
          gracePeriodEndsAt: null,
          canceledAt: null,
          arretSignaleLe: null,
        });
      }
      if (input.statut === "past_due") {
        c.paymentFailedAt ??= new Date();
        c.gracePeriodEndsAt ??= new Date(Date.now() + DELAI_IMPAYE_JOURS * 86_400_000);
      }
      if (input.statut === "canceled") c.canceledAt = new Date();
    }
  },
  async listerArretsASignaler(maintenant = new Date()) {
    await seed();
    return [...companies.values()].filter(
      (c) =>
        c.subscriptionStatus === "past_due" &&
        !c.arretSignaleLe &&
        !accesAutorise(c, maintenant).ok,
    );
  },
  async marquerArretSignale(companyId) {
    await seed();
    const c = companies.get(companyId);
    if (!c || c.arretSignaleLe) return false;
    c.arretSignaleLe = new Date();
    return true;
  },
  async estDesabonne(phone) {
    await seed();
    return desabonnes.has(phone);
  },

  async tachesFaites(profileId) {
    await seed();
    return [...tachesCochees.values()].filter((t) => t.profileId === profileId);
  },

  async cocherTache(profileId, tache, faite) {
    await seed();
    const cle = `${profileId}:${tache}`;
    if (!faite) tachesCochees.delete(cle);
    else if (!tachesCochees.has(cle)) tachesCochees.set(cle, { profileId, tache, faiteLe: new Date() });
  },

  async compterDemandesAvis(profileId, depuis) {
    await seed();
    return (
      demandesAvis.filter((d) => d.profileId === profileId && d.statut === "sent" && d.envoyeeA >= depuis).length +
      demandesProgrammees.filter(
        (d) => d.googleProfileId === profileId && d.statut === "sent" && d.concluLe && d.concluLe >= depuis,
      ).length
    );
  },

  async dernierEnvoiAvis(profileId, phone) {
    await seed();
    const dates = demandesAvis
      .filter((d) => d.profileId === profileId && d.clientPhone === phone)
      .map((d) => d.envoyeeA.getTime());
    for (const d of demandesProgrammees) {
      if (d.googleProfileId !== profileId || d.clientPhone !== phone) continue;
      if (d.statut === "sent" && d.concluLe) dates.push(d.concluLe.getTime());
    }
    return dates.length > 0 ? new Date(Math.max(...dates)) : null;
  },

  async enregistrerDemandeAvis(input) {
    await seed();
    demandesAvis.push({
      profileId: input.profileId,
      clientPhone: input.clientPhone,
      clientName: input.clientName ?? null,
      statut: input.statut,
      envoyeeA: new Date(),
    });
  },

  async enregistrerDesabonnement(phone) {
    await seed();
    desabonnes.add(phone);
  },

  async creerFacture(input) {
    await seed();
    if (input.stripeSessionId) {
      const deja = [...factures.values()].find(
        (f) => sessionsFacturees.get(f.numero) === input.stripeSessionId,
      );
      if (deja) return deja;
    }
    const annee = new Date().getFullYear();
    const sequence = (compteursFacture.get(annee) ?? 0) + 1;
    compteursFacture.set(annee, sequence);
    const facture: FactureRecord = {
      numero: `FA-${annee}-${String(sequence).padStart(4, "0")}`,
      userId: input.userId,
      clientNom: input.clientNom,
      clientEmail: input.clientEmail,
      designation: input.designation,
      montantCentimes: input.montantCentimes,
      devise: input.devise,
      tvaIde: input.tvaIde,
      emiseLe: new Date(),
      payeeLe: new Date(),
    };
    factures.set(facture.numero, facture);
    if (input.stripeSessionId) sessionsFacturees.set(facture.numero, input.stripeSessionId);
    return facture;
  },

  async marquerFactureEnvoyee(numero) {
    await seed();
    if (!factures.has(numero)) throw new Error(`Facture introuvable : ${numero}`);
  },

  async statistiquesAdmin() {
    await seed();
    const abonnements: Record<string, number> = {};
    const paliers: Record<string, number> = {};
    for (const c of companies.values()) {
      abonnements[c.subscriptionStatus] = (abonnements[c.subscriptionStatus] ?? 0) + 1;
      paliers[c.planId] = (paliers[c.planId] ?? 0) + 1;
    }
    let montant = 0;
    for (const f of factures.values()) montant += f.montantCentimes;
    const listeEntreprises = [...companies.values()];
    const actifs = listeEntreprises.filter(
      (c) => c.subscriptionStatus === "active" || c.subscriptionStatus === "past_due",
    );
    const maintenant = Date.now();
    /*
     * `trialEndsAt` NON NUL est exigé.
     *
     * Depuis la migration 026, NULL ne veut plus dire « essai sans échéance »
     * mais « essai PAS ENCORE DÉMARRÉ » — la fiche Google n'est pas rattachée.
     * Les compter ici affichait « 3 essais en cours » au-dessus d'une liste
     * disant « aucun essai en cours ». Ces comptes sont dans `attenteFiche`.
     */
    const enEssai = listeEntreprises.filter(
      (c) =>
        c.subscriptionStatus === "trialing" &&
        c.trialEndsAt !== null &&
        c.trialEndsAt.getTime() > maintenant,
    );
    const expires = listeEntreprises.filter(
      (c) =>
        c.subscriptionStatus === "trialing" &&
        c.trialEndsAt !== null &&
        c.trialEndsAt.getTime() <= maintenant,
    );

    /*
     * Séries vides mais BIEN FORMÉES : trente jours et douze mois, à zéro.
     *
     * Renvoyer une liste vide ferait afficher un graphique sans axe, qu'on
     * confondrait avec une panne. Un graphique plat dit « rien ne s'est encore
     * passé », ce qui est l'information juste.
     */
    const serie = (n: number, pas: "jour" | "mois"): PointSerie[] =>
      Array.from({ length: n }, (_, i) => {
        const d = new Date();
        if (pas === "jour") d.setDate(d.getDate() - (n - 1 - i));
        else d.setMonth(d.getMonth() - (n - 1 - i));
        return {
          cle: d.toISOString().slice(0, pas === "jour" ? 10 : 7),
          inscriptions: 0,
          revenuCentimes: 0,
        };
      });

    // Mêmes règles que dans pgRepo : le double doit refuser ce que la vraie
    // base refuserait, sinon un test passe ici et échoue en production.
    const avecFiche = new Set([...profiles.values()].map((p) => p.companyId));
    const enLigne = (c: (typeof listeEntreprises)[number]) => ({
      entreprise: c.companyName,
      palier: c.planId,
      joursRestants:
        c.trialEndsAt === null
          ? null
          : Math.ceil((c.trialEndsAt.getTime() - maintenant) / 86_400_000),
    });

    return {
      comptes: users.size,
      entreprises: companies.size,
      fiches: profiles.size,
      abonnes: actifs.map(enLigne),
      essais: [...enEssai]
        .sort((a, b) => a.trialEndsAt!.getTime() - b.trialEndsAt!.getTime())
        .map(enLigne),
      attenteFiche: listeEntreprises
        .filter(
          (c) =>
            !avecFiche.has(c.id) &&
            c.trialEndsAt === null &&
            c.subscriptionStatus !== "active" &&
            c.subscriptionStatus !== "past_due" &&
            c.subscriptionStatus !== "canceled",
        )
        .map(enLigne),
      abonnesActifs: actifs.length,
      essaisEnCours: enEssai.length,
      essaisExpires: expires.length,
      mrrCentimes: Math.round(actifs.reduce((n, c) => n + c.planAmount * 100, 0)),
      tauxConversionPourMille:
        users.size > 0 ? Math.round((actifs.length / users.size) * 1000) : 0,
      parJour: serie(30, "jour"),
      parMois: serie(12, "mois"),
      abonnements,
      paliers,
      avis: [...reviews.values()].filter((r) => !r.disparuLe).length,
      avisEnAttente: [...reviews.values()].filter((r) => r.status === "pending" && !r.disparuLe).length,
      demandesAvis: demandesAvis.length,
      desabonnements: desabonnes.size,
      smsCeMois: [...usageSms.values()].reduce((n, v) => n + v, 0),
      smsParEntreprise: [...usageSms.entries()]
        .filter(([cle]) => cle.endsWith(`:${new Date().toISOString().slice(0, 7)}`))
        .map(([cle, envoyes]) => {
          const c = companies.get(cle.slice(0, cle.lastIndexOf(":")));
          return {
            entreprise: c?.companyName ?? "—",
            palier: c?.planId ?? null,
            envoyes,
          };
        })
        .sort((a, b) => b.envoyes - a.envoyes),
      facturesEmises: factures.size,
      montantFactureCentimes: montant,
    };
  },

  async listerClients(profileId, limite = 100) {
    await seed();
    const parNumero = new Map<string, ClientRecord>();

    const obtenir = (phone: string) => {
      let c = parNumero.get(phone);
      if (!c) {
        c = {
          phone,
          name: null,
          dernierAvisDemande: null,
          dernierRendezVous: null,
          avisPrevuLe: null,
          avisNonEnvoye: null,
          desabonne: desabonnes.has(phone),
        };
        parNumero.set(phone, c);
      }
      return c;
    };

    for (const r of rendezVous.values()) {
      if (r.googleProfileId !== profileId) continue;
      const c = obtenir(r.clientPhone);
      c.name = c.name ?? r.clientName;
      if (!c.dernierRendezVous || r.requestedAt > c.dernierRendezVous) {
        c.dernierRendezVous = r.requestedAt;
      }
    }

    for (const d of demandesAvis) {
      if (d.profileId !== profileId || d.statut !== "sent") continue;
      const c = obtenir(d.clientPhone);
      c.name = c.name ?? d.clientName;
      if (!c.dernierAvisDemande || d.envoyeeA > c.dernierAvisDemande) {
        c.dernierAvisDemande = d.envoyeeA;
      }
    }

    for (const d of demandesProgrammees) {
      if (d.googleProfileId !== profileId) continue;
      const c = obtenir(d.clientPhone);
      c.name = c.name ?? d.clientName;
      if (d.statut === "pending") c.avisPrevuLe = d.prevueLe;
      if (d.statut === "sent" && d.concluLe) {
        if (!c.dernierAvisDemande || d.concluLe > c.dernierAvisDemande) {
          c.dernierAvisDemande = d.concluLe;
        }
      }
      if (d.statut === "failed" || d.statut === "skipped") c.avisNonEnvoye = d.motif;
    }
    // Un envoi réussi ou prévu efface l'échec précédent : l'artisan n'a plus
    // rien à en faire.
    for (const c of parNumero.values()) {
      if (c.avisPrevuLe || c.dernierAvisDemande) c.avisNonEnvoye = null;
    }

    return [...parNumero.values()]
      .sort((a, b) => {
        const da = a.avisPrevuLe ?? a.dernierRendezVous ?? a.dernierAvisDemande ?? new Date(0);
        const db = b.avisPrevuLe ?? b.dernierRendezVous ?? b.dernierAvisDemande ?? new Date(0);
        return db.getTime() - da.getTime();
      })
      .slice(0, limite);
  },

  async demarrerEssaiSiPremiereFiche(companyId, fin) {
    await seed();
    const c = companies.get(companyId);
    if (!c || c.subscriptionStatus !== "trialing" || c.trialStartedAt) return null;
    c.trialStartedAt = new Date();
    c.trialEndsAt = fin;
    return fin;
  },

  // --- Suivi de position (Geo-Grid) -----------------------------------------

  async listerMotsClesARelever(avant, limite = 20) {
    await seed();
    // Memes exigences que la vraie base : sans place_id ni coordonnees, la
    // fiche n'est pas relevable. Le double doit refuser ce qu'elle refuse.
    const exploitables = new Set(
      [...profiles.values()]
        .filter((p) => p.placeId && p.latitude != null && p.longitude != null)
        // Un relevé se paie : un compte dont l'accès est fermé n'en déclenche plus.
        .filter((p) => {
          const c = companies.get(p.companyId);
          return c !== undefined && accesAutorise(c).travailler;
        })
        .map((p) => p.id),
    );
    return [...motsClesSuivis.values()]
      .filter((k) => exploitables.has(k.profileId))
      .filter((k) => k.dernierReleve === null || k.dernierReleve < avant)
      .sort((a, b) => (a.dernierReleve?.getTime() ?? 0) - (b.dernierReleve?.getTime() ?? 0))
      .slice(0, limite)
      .map((k) => {
        const p = profiles.get(k.profileId)!;
        const c = companies.get(p.companyId);
        return {
          id: `${k.profileId}:${k.motCle}`,
          googleProfileId: k.profileId,
          motCle: k.motCle,
          placeId: p.placeId as string,
          latitude: p.latitude as number,
          longitude: p.longitude as number,
          pays: c?.country ?? "CH",
        };
      });
  },

  async creerMotCleSuivi(googleProfileId, motCle) {
    await seed();
    const cle = `${googleProfileId}:${motCle}`;
    if (motsClesSuivis.has(cle)) return;
    motsClesSuivis.set(cle, { profileId: googleProfileId, motCle, dernierReleve: null });
  },

  async enregistrerReleve(input) {
    await seed();
    releves.push({
      profileId: input.googleProfileId,
      motCle: input.motCle,
      points: input.points,
      le: new Date(),
    });
    const k = motsClesSuivis.get(`${input.googleProfileId}:${input.motCle}`);
    if (k) k.dernierReleve = new Date();
  },

  async listerMotsClesSuivis(googleProfileId) {
    await seed();
    return [...motsClesSuivis.values()]
      .filter((k) => k.profileId === googleProfileId)
      .map((k) => ({ motCle: k.motCle, dernierReleve: k.dernierReleve }));
  },

  async retirerMotCleSuivi(googleProfileId, motCle) {
    await seed();
    motsClesSuivis.delete(`${googleProfileId}:${motCle}`);
  },

  async listerReleves(googleProfileId, depuis) {
    await seed();
    return releves
      .filter((r) => r.profileId === googleProfileId && r.le >= depuis)
      .map((r) => ({ motCle: r.motCle, points: r.points, le: r.le }))
      .reverse();
  },

  async prendreFichesVisibiliteIa({ planIds, maintenant, relance, limite }) {
    await seed();
    const due = (id: string) => visibiliteIaDue.get(id)?.getTime() ?? 0;
    const prises = [...profiles.values()]
      .filter((p) => {
        const c = companies.get(p.companyId);
        return (
          c !== undefined &&
          planIds.includes(c.planId ?? "") &&
          accesAutorise(c, maintenant).travailler &&
          Boolean(p.city?.trim()) &&
          due(p.id) <= maintenant.getTime()
        );
      })
      .sort((a, b) => due(a.id) - due(b.id))
      .slice(0, limite);
    return prises.map((p) => {
      visibiliteIaDue.set(p.id, relance);
      const c = companies.get(p.companyId)!;
      return {
        googleProfileId: p.id,
        nom: p.businessName,
        ville: p.city as string,
        tradeType: c.tradeType,
        pays: c.country,
      };
    });
  },

  async enregistrerVisibiliteIa({ googleProfileId, reponses, le, prochaine }) {
    await seed();
    for (const r of reponses) questionsIaPosees.push({ profileId: googleProfileId, ...r, le });
    visibiliteIaDue.set(googleProfileId, prochaine);
  },

  async listerVisibiliteIa(googleProfileId, depuis) {
    await seed();
    return questionsIaPosees
      .filter((r) => r.profileId === googleProfileId && r.le >= depuis)
      .map(({ question, citee, le }) => ({ question, citee, le }))
      .sort((a, b) => b.le.getTime() - a.le.getTime());
  },

  async programmerDemandeAvis(input) {
    await seed();
    const enAttente = demandesProgrammees.some(
      (d) =>
        d.googleProfileId === input.profileId &&
        d.clientPhone === input.clientPhone &&
        d.statut === "pending",
    );
    if (enAttente) return false;
    demandesProgrammees.push({
      id: `da-${crypto.randomUUID()}`,
      googleProfileId: input.profileId,
      clientPhone: input.clientPhone,
      clientName: input.clientName,
      prevueLe: input.prevueLe,
      statut: "pending",
      motif: null,
      concluLe: null,
    });
    return true;
  },

  async prendreDemandesAvisDues(maintenant, limite = 20) {
    await seed();
    const dues = demandesProgrammees
      .filter((d) => d.statut === "pending" && d.prevueLe <= maintenant)
      .sort((a, b) => a.prevueLe.getTime() - b.prevueLe.getTime())
      .slice(0, limite);
    for (const d of dues) {
      d.statut = "failed";
      d.motif = "envoi interrompu";
    }
    return dues.map(({ id, googleProfileId, clientPhone, clientName }) => ({
      id,
      googleProfileId,
      clientPhone,
      clientName,
    }));
  },

  async conclureDemandeAvis(id, statut, motif = null) {
    await seed();
    const d = demandesProgrammees.find((x) => x.id === id);
    if (!d) throw new Error(`Demande d'avis introuvable : ${id}`);
    d.statut = statut;
    d.motif = motif;
    d.concluLe = new Date();
  },

  async majAvisAutomatique(profileId, actif) {
    await seed();
    const p = profiles.get(profileId);
    if (!p) throw new Error(`Fiche introuvable : ${profileId}`);
    p.avisAutomatique = actif;
  },

  async listerEssaisARappeler(maintenant = new Date()) {
    await seed();
    const limite = maintenant.getTime() + 24 * 3600 * 1000;
    const resultat = [];
    for (const c of companies.values()) {
      if (c.subscriptionStatus !== "trialing" || !c.trialEndsAt) continue;
      if (rappelsEssai.has(c.id)) continue;
      const fin = c.trialEndsAt.getTime();
      if (fin <= maintenant.getTime() || fin > limite) continue;
      const u = users.get(c.userId);
      // Sans mobile, pas de rappel : on écarte plutôt que d'échouer.
      if (!u?.phoneNumber) continue;
      resultat.push({
        companyId: c.id,
        companyName: c.companyName,
        phoneNumber: u.phoneNumber,
      });
    }
    return resultat;
  },

  async marquerRappelEssai(companyId) {
    await seed();
    rappelsEssai.add(companyId);
  },

  async compterSmsDuMois(companyId) {
    await seed();
    return usageSms.get(`${companyId}:${new Date().toISOString().slice(0, 7)}`) ?? 0;
  },

  async incrementerSmsDuMois(companyId) {
    await seed();
    const cle = `${companyId}:${new Date().toISOString().slice(0, 7)}`;
    usageSms.set(cle, (usageSms.get(cle) ?? 0) + 1);
  },

  async listerFichesPourVideo() {
    await seed();
    const sorties: FichePourVideo[] = [];
    for (const p of profiles.values()) {
      const entreprise = companies.get(p.companyId);
      if (!entreprise) continue;
      sorties.push({
        googleProfileId: p.id,
        companyId: p.companyId,
        businessName: p.businessName,
        city: p.city ?? "",
        tradeType: entreprise.tradeType,
        planId: entreprise.planId ?? null,
        subscriptionStatus: entreprise.subscriptionStatus,
        trialEndsAt: entreprise.trialEndsAt ?? null,
        gracePeriodEndsAt: entreprise.gracePeriodEndsAt ?? null,
      });
    }
    return sorties;
  },

  async reserverPostVideo(googleProfileId, clePeriode) {
    await seed();
    const cle = `${googleProfileId}:${clePeriode}`;
    // Le Map joue ici le rôle de la contrainte d'unicité de PostgreSQL.
    if (postsVideo.has(cle)) return null;
    const id = `video-${postsVideo.size + 1}`;
    postsVideo.set(cle, { id, statut: "pending" });
    return id;
  },

  async marquerVideoGeneree(id, input) {
    await seed();
    for (const enregistrement of postsVideo.values()) {
      if (enregistrement.id === id) {
        Object.assign(enregistrement, { statut: "generated", ...input });
        return;
      }
    }
  },

  async marquerVideoEchouee(id, motif) {
    await seed();
    for (const enregistrement of postsVideo.values()) {
      if (enregistrement.id === id) {
        Object.assign(enregistrement, { statut: "failed", motif });
        return;
      }
    }
  },

  async coutVideoDuMois() {
    await seed();
    let somme = 0;
    for (const e of postsVideo.values()) {
      if (typeof e.coutUsd === "number") somme += e.coutUsd;
    }
    return somme;
  },

  async libererPostVideo(id) {
    await seed();
    for (const [cle, enregistrement] of postsVideo.entries()) {
      if (enregistrement.id === id) {
        postsVideo.delete(cle);
        return;
      }
    }
  },

  async listerPosts(profileId, limite = 20) {
    await seed();
    return [...posts.values()]
      .filter((p) => p.googleProfileId === profileId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limite);
  },

  async creerPost(input) {
    await seed();
    const post: PostRecord = {
      id: `p-${crypto.randomUUID()}`,
      googleProfileId: input.profileId,
      content: input.content,
      topicTag: input.topicTag,
      scheduledAt: input.scheduledAt,
      status: "draft",
      createdAt: new Date(),
    };
    posts.set(post.id, post);
    return post;
  },

  async majPost(input) {
    await seed();
    const p = posts.get(input.postId);
    // Le contrôle de propriété porte sur la fiche : sans lui, un identifiant
    // deviné laisserait réécrire la publication d'un autre artisan.
    if (!p || p.googleProfileId !== input.profileId) {
      throw new Error(`Publication introuvable : ${input.postId}`);
    }
    p.content = input.content;
  },

  async findAssistantSettings(widgetKey) {
    await seed();
    return reglagesAssistant.get(widgetKey) ?? null;
  },

  async creerReglagesAssistant(profileId) {
    await seed();
    const existants = [...reglagesAssistant.values()].find(
      (r) => r.googleProfileId === profileId,
    );
    if (existants) return existants;
    const reglages: AssistantSettingsRecord = {
      googleProfileId: profileId,
      widgetKey: genererWidgetKey(),
      allowedOrigins: [],
      faqContext: null,
      widgetColor: "#7c3aed",
      dailyMessageLimit: 200,
      isActive: false,
      siteUrl: null,
      siteTexte: null,
      sitePages: 0,
      siteLuLe: null,
    };
    reglagesAssistant.set(reglages.widgetKey, reglages);
    return reglages;
  },

  async findAssistantSettingsForUser(userId, profileId) {
    await seed();
    const p = profiles.get(profileId);
    if (!p) return null;
    const company = companies.get(p.companyId);
    if (!company || company.userId !== userId) return null;
    return (
      [...reglagesAssistant.values()].find((r) => r.googleProfileId === profileId) ?? null
    );
  },

  async majReglagesAssistant(input) {
    await seed();
    const r = [...reglagesAssistant.values()].find(
      (x) => x.googleProfileId === input.profileId,
    );
    if (!r) throw new Error(`Réglages introuvables : ${input.profileId}`);
    if (input.allowedOrigins !== undefined) r.allowedOrigins = input.allowedOrigins;
    if (input.faqContext !== undefined) r.faqContext = input.faqContext;
    if (input.isActive !== undefined) r.isActive = input.isActive;
  },

  async majSiteAssistant(input) {
    await seed();
    const r = [...reglagesAssistant.values()].find((x) => x.googleProfileId === input.profileId);
    if (!r) throw new Error(`Réglages introuvables : ${input.profileId}`);
    r.siteUrl = input.url;
    r.siteTexte = input.texte;
    r.sitePages = input.pages;
    r.siteLuLe = new Date();
  },

  async listerFaqAssistant(profileId) {
    await seed();
    return [...faqAssistant.values()]
      .filter((f) => f.profileId === profileId)
      .sort(
        (a, b) =>
          Number(a.reponse !== null) - Number(b.reponse !== null) ||
          (a.reponse === null ? b.fois - a.fois : 0),
      )
      .map(({ id, question, reponse, fois }) => ({ id, question, reponse, fois }));
  },

  async enregistrerFaqAssistant({ profileId, id, question, reponse }) {
    await seed();
    const existante = [...faqAssistant.values()].find(
      (f) =>
        f.profileId === profileId &&
        (id ? f.id === id : f.question.toLowerCase() === question.toLowerCase()),
    );
    if (id && !existante) throw new Error(`Question introuvable : ${id}`);
    if (existante) Object.assign(existante, { question, reponse });
    else {
      const nouvelle = { id: crypto.randomUUID(), profileId, question, reponse, fois: 1 };
      faqAssistant.set(nouvelle.id, nouvelle);
    }
  },

  async supprimerFaqAssistant(profileId, id) {
    await seed();
    if (faqAssistant.get(id)?.profileId === profileId) faqAssistant.delete(id);
  },

  async noterQuestionOuverte(profileId, question, max) {
    await seed();
    const siennes = [...faqAssistant.values()].filter((f) => f.profileId === profileId);
    const connue = siennes.find((f) => f.question.toLowerCase() === question.toLowerCase());
    if (connue) {
      if (connue.reponse === null) connue.fois++;
      return;
    }
    if (siennes.filter((f) => f.reponse === null).length >= max) return;
    const id = crypto.randomUUID();
    faqAssistant.set(id, { id, profileId, question, reponse: null, fois: 1 });
  },

  async compterMessagesAssistant(profileId) {
    await seed();
    return usageAssistant.get(`${profileId}:${new Date().toISOString().slice(0, 10)}`) ?? 0;
  },

  async incrementerMessagesAssistant(profileId) {
    await seed();
    const cle = `${profileId}:${new Date().toISOString().slice(0, 10)}`;
    usageAssistant.set(cle, (usageAssistant.get(cle) ?? 0) + 1);
  },

  async creerRendezVous(input) {
    await seed();
    const deja = [...rendezVous.values()].some(
      (x) =>
        x.googleProfileId === input.profileId &&
        x.clientPhone === input.clientPhone &&
        x.status === "confirmed" &&
        x.requestedAt.getTime() === input.requestedAt.getTime(),
    );
    if (deja) return false;
    const r: RendezVousRecord = {
      id: `rdv-${crypto.randomUUID()}`,
      googleProfileId: input.profileId,
      clientName: input.clientName,
      clientPhone: input.clientPhone,
      clientEmail: input.clientEmail ?? null,
      requestedAt: input.requestedAt,
      details: input.details ?? null,
      status: "confirmed",
    };
    rendezVous.set(r.id, r);
    return true;
  },

  async listerRendezVous(profileId, limite = 50) {
    await seed();
    return [...rendezVous.values()]
      .filter((r) => r.googleProfileId === profileId)
      .sort((a, b) => a.requestedAt.getTime() - b.requestedAt.getTime())
      .slice(0, limite);
  },

  async majStatutRendezVous(input) {
    await seed();
    const r = rendezVous.get(input.rendezVousId);
    // Le contrôle porte sur la fiche : un identifiant deviné ne doit pas
    // laisser modifier le rendez-vous d'un autre artisan.
    if (!r || r.googleProfileId !== input.profileId) {
      throw new Error(`Rendez-vous introuvable : ${input.rendezVousId}`);
    }
    r.status = input.statut;
  },

  async listWeeklyStats() {
    await seed();
    const out: WeeklyStatsRecord[] = [];
    for (const p of profiles.values()) {
      const company = companies.get(p.companyId);
      if (!company) continue;
      const user = users.get(company.userId);
      // Sans numéro, pas de rapport : on saute plutôt que d'échouer, un
      // artisan sans mobile enregistré ne devant pas bloquer la tournée des
      // autres.
      if (!user?.phoneNumber) continue;

      const pending = [...reviews.values()].filter(
        (r) =>
          r.googleProfileId === p.id && r.status === "pending" &&
          r.aiReplyDraft && !r.accordLe && !r.refusLe && !r.disparuLe,
      ).length;

      // Si le propriétaire est une agence en marque blanche, c'est SA marque
      // qui doit figurer dans le SMS, jamais la nôtre.
      const agence = [...agencies.values()].find((a) => a.userId === company.userId);

      out.push({
        googleProfileId: p.id,
        businessName: p.businessName,
        phoneNumber: user.phoneNumber,
        bestPosition: p.bestPosition,
        previousPosition: p.previousPosition,
        callsGenerated: p.callsGenerated,
        directionsGenerated: p.directionsGenerated,
        pendingReviews: pending,
        brandName: agence?.brandName ?? null,
      });
    }
    return out;
  },

  async saveReviewDraft(reviewId, draft) {
    await seed();
    const r = reviews.get(reviewId);
    if (!r) throw new Error(`Avis introuvable : ${reviewId}`);
    r.aiReplyDraft = draft;
    // `replyText` et `status` restent intacts : NOTRE RÉPONSE n'est pas
    // envoyée, et l'avis continue d'apparaître dans « à valider ». L'avis du
    // client, lui, reste visible sur la fiche Google — nous n'y touchons
    // jamais, et le formuler ainsi évite de laisser croire le contraire.
    r.status = "pending";
  },
};

/**
 * Choisit l'implémentation du dépôt.
 *
 * `DATABASE_URL` présente → PostgreSQL. Absente → mémoire.
 *
 * LE CAS DANGEREUX EST « PRODUCTION SANS DATABASE_URL »
 *
 * Retomber silencieusement sur la mémoire donnerait une application qui semble
 * marcher : on crée un compte, on se connecte, tout répond — et le premier
 * redémarrage efface le client. C'est exactement l'état dans lequel ce SaaS a
 * tourné en production le 30 août 2026, base PostgreSQL vide à côté. On échoue
 * donc bruyamment plutôt que de laisser croire.
 *
 * L'import de pgRepo est STATIQUE. Un `require()` conditionnel a été essayé
 * d'abord, pour éviter d'embarquer le pilote `pg` quand il ne sert pas : sous
 * le bundler de Next, il renvoie `undefined` — la connexion échouait en
 * production sur « Cannot read properties of undefined ». Le pilote pèse peu,
 * et toutes les routes concernées déclarent déjà `runtime = "nodejs"`.
 */
export function getRepo(): Repo {
  if (process.env.DATABASE_URL) return pgRepo;
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "DATABASE_URL absente en production. Le dépôt en mémoire perdrait tous " +
        "les comptes, sessions et avis au premier redémarrage — un client créé " +
        "aujourd'hui aurait disparu demain. Configurez DATABASE_URL.",
    );
  }
  return memoryRepo;
}

/** Réservé aux tests. */
export function __resetRepo() {
  /*
   * TOUS les stockages en mémoire, sans exception.
   *
   * Trois d'entre eux manquaient — compteurs de factures, d'assistant et de
   * SMS — et l'état fuyait d'un test à l'autre : un test isolé passait, la
   * suite complète échouait, et le coupable était le test précédent. Ajouter un
   * stockage sans l'ajouter ici recrée ce piège.
   */
  users.clear();
  preparations.clear();
  connexions.clear();
  avisLusLe.clear();
  companies.clear();
  profiles.clear();
  reviews.clear();
  agencies.clear();
  magicLinks.clear();
  evenementsStripe.clear();
  demandesAvis.length = 0;
  demandesProgrammees.length = 0;
  desabonnes.clear();
  factures.clear();
  compteursFacture.clear();
  sessionsFacturees.clear();
  reglagesAssistant.clear();
  usageAssistant.clear();
  faqAssistant.clear();
  rendezVous.clear();
  posts.clear();
  tachesCochees.clear();
  usageSms.clear();
  motsClesSuivis.clear();
  releves.length = 0;
  questionsIaPosees.length = 0;
  visibiliteIaDue.clear();
  rappelsEssai.clear();
  seeded = false;
}
