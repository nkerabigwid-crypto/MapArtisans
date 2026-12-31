/**
 * MapArtisans — données de démonstration.
 * Structure calquée sur le schéma PostgreSQL v1.3 (voir cahier des charges).
 * Aucun appel réseau : tout est mocké pour faire tourner le frontend sans
 * backend, sans clés API Google / Stripe / Twilio / OpenAI.
 */

export type GeoPointStatus = "good" | "warn" | "bad";
/** `approved` : le client a dit OK, la réponse attend d'être mise en ligne. */
export type ReviewStatus = "published" | "needs_review" | "approved" | "no_reply";
export type PostStatus = "published" | "scheduled" | "draft";
export type FlagReason = "keyword_stuffing" | "duplicate" | "fake_address";

/**
 * Pays francophones desservis. La liste est volontairement ouverte : le SaaS
 * s'adresse à tout le marché francophone, pas au seul couple France/Suisse.
 */
export type Country = "CH" | "FR" | "BE" | "LU" | "CA" | "MC";

export interface Company {
  id: string;
  company_name: string;
  trade_type: string;
  country: Country;
  /** Toujours CHF : l'éditeur est suisse et facture dans sa devise. */
  currency: "CHF";
  plan_id: PlanId;
  /**
   * `incomplete` est le statut d'un compte créé mais jamais payé — c'est la
   * VALEUR PAR DÉFAUT en base depuis l'origine, et elle manquait ici. Le
   * tableau de bord affichait donc « INCOMPLETE » en brut à chaque nouvel
   * inscrit, faute de libellé correspondant.
   */
  subscription_status: "incomplete" | "trialing" | "active" | "past_due" | "canceled";
  /** Par mois, même à l'année : voir la migration 036. */
  plan_amount: number;
  periode: Periode;
  /** Date du premier échec de prélèvement — alimente le bandeau `past_due`. */
  payment_failed_at: string | null;
  /** Fin du délai de grâce : au-delà, le service s'interrompt. */
  grace_period_ends_at: string | null;
  /** Date de résiliation effective — alimente l'écran de blocage. */
  canceled_at: string | null;
}

/**
 * Facturation en francs suisses pour tous les marchés francophones.
 * L'éditeur étant suisse, la devise ne dépend pas du pays du client.
 */
/**
 * Statut d'abonnement, en francais.
 *
 * Les valeurs viennent de Stripe et sont en anglais. Affichees brutes, elles
 * donnaient « TRIALING » sous le prix, dans l'ecran de reglages de l'artisan.
 * Le code qui les produit n'est pas celui qui les lit : ici, c'est un client
 * qui paie, pas un developpeur.
 *
 * Le repli renvoie la valeur telle quelle plutot qu'un texte vague : un statut
 * inconnu doit se voir pour etre corrige, pas se fondre dans « en cours ».
 */
export function libelleStatutAbonnement(statut: string): string {
  return (
    {
      trialing: "Période d'essai",
      active: "Actif",
      past_due: "Paiement en échec",
      canceled: "Résilié",
      incomplete: "Inscription non terminée",
    }[statut] ?? statut
  );
}

export function formatPlanLabel(company: Pick<Company, "plan_amount" | "periode">) {
  const centimes = Math.round(company.plan_amount * 100);
  return company.periode === "an"
    ? `${formatPrix(centimes * 12)} CHF / an`
    : `${formatPrix(centimes)} CHF / mois`;
}

/** Au mois, ou une année payée d'avance. */
export type Periode = "mois" | "an";

/** Déo, 30.12.2026 : 10 % de réduction pour le paiement annuel. */
export const REMISE_ANNUELLE = 10;

export const lirePeriode = (v: unknown): Periode => (v === "an" ? "an" : "mois");

/** En centimes : 44.10 n'est pas un nombre exact. */
export function prixParMoisCentimes(plan: Pick<Plan, "amount">, periode: Periode): number {
  return plan.amount * (periode === "an" ? 100 - REMISE_ANNUELLE : 100);
}

/** Ce que le client paie en une fois. */
export function prixCentimes(plan: Pick<Plan, "amount">, periode: Periode): number {
  return prixParMoisCentimes(plan, periode) * (periode === "an" ? 12 : 1);
}

/** « 49 », « 529.20 » : les centimes seulement quand il y en a. */
export function formatPrix(centimes: number): string {
  return centimes % 100 === 0 ? String(centimes / 100) : (centimes / 100).toFixed(2);
}

/**
 * Paliers vendus. Le palier « agence » a été retiré le 29 août 2026 : revendu
 * avec la marge d'une agence, le même logiciel arrivait plus cher chez
 * l'artisan que sur notre propre page de tarifs. Une agence qui gère cinq
 * clients souscrit désormais cinq abonnements au prix affiché — un seul prix
 * public, vérifiable par tout le monde.
 */
export type PlanId = "basique" | "essentiel" | "professionnel";

export interface Plan {
  id: PlanId;
  name: string;
  /** Montant mensuel en CHF. */
  amount: number;
  /** À qui ce palier s'adresse, en une phrase. */
  audience: string;
  features: string[];
  /** Ce que le palier précédent n'avait pas — évite de relire toute la liste. */
  highlight: string | null;
  recommended: boolean;
  /**
   * Nombre d'établissements inclus.
   *
   * C'est la seule limite qui sépare un artisan d'une agence dans le modèle de
   * données : une agence est un utilisateur qui détient plusieurs entreprises
   * (`Company.userId` n'est volontairement PAS unique). Sans ce plafond, un
   * compte à 49 CHF peut gérer cinquante fiches et ne jamais payer davantage.
   */
  maxProfiles: number;
  /** Mots-clés suivis par établissement. Chacun coûte un relevé par semaine. */
  maxKeywords: number;
}

/**
 * Grille tarifaire — deux paliers, tous deux en CHF.
 *
 * La Geo-Grid figure dans les DEUX paliers, et ce n'est pas un oubli : c'est
 * l'argument sur lequel le client est démarché. La vendre en option reviendrait
 * à ne pas livrer ce qui a été montré à la prospection.
 *
 * Le second palier ne vend pas « plus de fonctions » mais un autre métier :
 * l'agence revend le service sous sa marque. D'où la marque blanche et le
 * générateur d'audits, qui n'ont aucun sens pour un artisan seul.
 */
/**
 * Le renvoi au palier précédent est un TITRE, pas une fonction.
 *
 * « Tout ce que contient Essentiel » figurait dans `features`, avec la même
 * puce que « Support prioritaire ». Deux natures d'information au même rang :
 * l'une désigne cinq lignes qu'on ne relit pas, l'autre en désigne une.
 * Remontée en intertitre, elle devient la clé de lecture de tout ce qui suit.
 *
 * La fonction vit ici, et non dans un composant, parce que la page d'accueil
 * et la page d'abonnement affichent la MÊME grille : deux découpages
 * divergents feraient douter qu'il s'agisse des mêmes formules.
 *
 * La détection est volontairement littérale : si la formulation change
 * ci-dessous, la ligne redevient une fonction ordinaire et rien ne casse.
 */
const RENVOI_PALIER = /^Tout ce que contient (.+)$/;

export function decouperFonctions(features: readonly string[]): {
  /** Intertitre de la liste — « Tout Basique, plus : » ou le libellé neutre. */
  titre: string;
  /** Les fonctions propres au palier, renvoi retiré. */
  restantes: string[];
  /** Ce qui n'est pas encore livré : jamais dans la liste cochée. */
  aVenir: string[];
} {
  const renvoi = features.find((f) => RENVOI_PALIER.test(f));
  const precedent = renvoi?.match(RENVOI_PALIER)?.[1];
  return {
    titre: precedent ? `Tout ${precedent}, plus :` : "Ce qui est inclus",
    restantes: features.filter((f) => f !== renvoi && !f.startsWith("Bientôt")),
    aVenir: features.filter((f) => f.startsWith("Bientôt")),
  };
}

export const PLANS: Plan[] = [
  {
    id: "basique",
    name: "Basique",
    amount: 49,
    audience:
      "L'indépendant qui veut des avis après chaque client et être trouvé, sans y passer de temps.",
    features: [
      // Déo, 30.12.2026 : création ou mise à jour de la fiche, UNE FOIS. C'est du
      // travail à la main : sans « une fois », 49 CHF achèteraient des
      // modifications toute l'année, ce que vend Professionnel. « Premier mois
      // payé » : pas de fiche offerte à qui repart pendant l'essai.
      "1 établissement : nous créons votre fiche Google, ou la mettons à jour, une fois au départ, dès le premier mois payé",
      // C'est le geste qui fait vivre une fiche : le réserver au palier
      // intermédiaire priverait de résultats ceux qui en ont le plus besoin.
      "Vos clients servis reçoivent la demande d'avis par SMS, automatiquement",
      // Déo, 30.12.2026 : possible sans l'accès automatique de Google. Le client
      // nous ajoute comme gestionnaire, l'IA écrit, il dit OK, nous publions à la
      // main. « Votre OK » vaut pour les bons avis comme pour les mauvais.
      "Chaque avis reçoit sa réponse, bon ou mauvais : vous la lisez par e-mail, vous dites OK, nous la publions",
      "Suivi Geo-Grid : 1 mot-clé",
      "Rapport SMS chaque semaine",
    ],
    highlight: "Fini les avis oubliés : vous notez qui vous avez servi, le reste part tout seul.",
    recommended: false,
    maxProfiles: 1,
    maxKeywords: 1,
  },
  {
    id: "essentiel",
    name: "Essentiel",
    amount: 99,
    audience:
      "L'entreprise qui veut répondre à chaque client, même en plein travail, et savoir où on la trouve.",
    features: [
      // Demandé par Déo le 30.12.2026. « Questions de vos clients » et non « tous
      // les problèmes » : un assistant qui promet de tout savoir inventerait. Ce
      // qu'il ignore, il le transmet — c'est la ligne suivante.
      "Un assistant virtuel répond aux questions de vos clients, jour et nuit, sur votre site ou par un simple lien",
      "Il retient tout : votre site, vos questions fréquentes, et chaque nouvelle réponse que vous lui donnez",
      // Formulation surveillée : ne jamais réintroduire l'idée d'un QR code
      // qui trierait les clients selon leur satisfaction. La conformité est
      // portée par `highlight`, où elle devient un argument plutôt qu'une
      // réserve noyée au milieu de la liste.
      "QR code à présenter sur vos devis, factures et véhicules",
      "Suivi Geo-Grid : 5 mots-clés",
      "Historique des positions sur 12 mois",
      // Déo, 31.12.2026. On promet de MESURER, jamais d'être cité : personne ne
      // décide de ce que répond une IA. Et pas « ChatGPT » dans le nom : OpenAI
      // interdit ses marques dans un nom de fonction.
      "Visibilité IA : chaque semaine, nous demandons à l'IA qui elle conseille pour votre métier dans votre ville, et vous voyez combien de fois c'est vous",
      "Support prioritaire",
      "Tout ce que contient Basique",
    ],
    highlight: "Un client pose sa question à 22 h : il a sa réponse, et peut vous laisser son numéro.",
    recommended: true,
    maxProfiles: 1,
    maxKeywords: 5,
  },
  {
    id: "professionnel",
    name: "Professionnel",
    amount: 149,
    audience:
      "L'entreprise qui veut nous confier sa fiche Google et ses réseaux sociaux, et garder tous ses rendez-vous au même endroit.",
    features: [
      // Fait à la main par nous, sans l'accord de Google : le client nous ajoute
      // comme gestionnaire, sans donner de mot de passe. « Dès le premier mois
      // payé » : créer une fiche et deux comptes pendant l'essai gratuit serait
      // du travail offert à qui repart au quatorzième jour.
      "Nous gérons votre fiche Google toute l'année, et créons et gérons votre page Facebook et votre compte Instagram, dès le premier mois payé",
      "Votre agenda en ligne : tous vos rendez-vous sur votre téléphone, plus aucun oublié",
      "Rendez-vous terminé ? La demande d'avis part toute seule",
      // FORMULATION VOLONTAIREMENT PRUDENTE.
      //
      // Google documente trois critères de classement local — pertinence,
      // distance, notoriété. La fréquence de publication n'en fait pas partie.
      // Écrire « améliore votre référencement » serait une allégation inexacte
      // sur une prestation payante, ce que la LCD art. 3 al. 1 let. b interdit,
      // et le premier artisan qui ne verrait pas sa position bouger aurait
      // raison de le reprocher.
      //
      // Ce que les publications font réellement : occuper la fiche. Entre deux
      // plombiers, l'un a une fiche vivante, l'autre est muet depuis deux ans.
      // C'est un argument de conversion, et il est réel.
      // Un nombre, et pas « des publications » : une promesse sans quantité
      // devient un désaccord au premier mois. L'accord du client précède toujours.
      "Une publication par semaine : vous la relisez par e-mail ou WhatsApp, nous la mettons en ligne après votre accord",
      "Tout ce que contient Essentiel",
      // Demandé par Déo le 30.12.2026 : une secrétaire au téléphone, comme Marine
      // chez ValTransfer. Elle n'existe pas encore pour nos clients : tant qu'un
      // abonné ne peut pas s'en servir, elle n'est pas incluse.
      "Bientôt : le même assistant répond aussi à votre téléphone, note le rendez-vous et vous alerte par SMS",
    ],
    highlight: "Vous travaillez, nous tenons votre vitrine en ligne.",
    recommended: false,
    maxProfiles: 1,
    maxKeywords: 5,
  },
];

/**
 * Un compte peut-il rattacher une fiche de plus ?
 *
 * À APPELER SUR LE SERVEUR, avant toute création. L'interface peut s'en servir
 * pour griser un bouton, mais un bouton grisé n'est pas une limite : la seule
 * vérification qui compte est celle du serveur, juste avant l'écriture.
 *
 * Une agence est modélisée comme un utilisateur qui détient plusieurs
 * entreprises — décision produit du 29 août 2026 : les agences sont
 * indépendantes, la fiche leur appartient. Il n'y a donc ni table
 * d'appartenance, ni double propriétaire ; `Company.userId` porte l'agence.
 */
export function peutAjouterFiche(
  planId: PlanId,
  fichesActuelles: number,
): { ok: true } | { ok: false; plafond: number; message: string } {
  const plan = PLANS.find((p) => p.id === planId);
  // Un plan inconnu ne doit pas ouvrir les vannes : on refuse. Le cas se
  // présente si un palier est retiré du catalogue alors que des comptes le
  // portent encore — refuser une création est réparable, l'inverse ne l'est pas.
  if (!plan) {
    return { ok: false, plafond: 0, message: "Formule inconnue. Contactez le support." };
  }
  if (fichesActuelles < plan.maxProfiles) return { ok: true };
  return {
    ok: false,
    plafond: plan.maxProfiles,
    message:
      plan.maxProfiles === 1
        ? `La formule ${plan.name} couvre un seul établissement.`
        : `La formule ${plan.name} couvre ${plan.maxProfiles} établissements.`,
  };
}


/** Ce que l'accueil et les réglages disent de l'assistant. */
export interface EtatAssistant {
  inclus: boolean;
  actif: boolean;
  /** Questions de clients qui attendent la réponse de l'entreprise. */
  questionsOuvertes: number;
}

/** L'assistant du site commence avec Essentiel (demandé par Déo le 30.12.2026). */
export function assistantInclus(planId: string): boolean {
  return planId === "essentiel" || planId === "professionnel";
}

/** « Visibilité IA » commence avec Essentiel (Déo, 31.12.2026). Chaque question est payée. */
export function visibiliteIaIncluse(planId: string): boolean {
  return planId === "essentiel" || planId === "professionnel";
}

export interface EtatVisibiliteIa {
  /** Ce qui empêche de mesurer. `nom` : il ne contient que le métier et la ville. */
  empechement: "ville" | "metier" | "nom" | null;
  /** `null` tant que l'IA n'a pas encore été interrogée. */
  dernierLe: string | null;
  /** Les questions du dernier passage. */
  dernieres: { question: string; citee: boolean }[];
  /** Total par mois (« 2027-01 »), le plus récent d'abord. */
  mois: { mois: string; citations: number; total: number }[];
}

/**
 * Mots-clés suivis par formule. Une formule inconnue retombe sur le minimum :
 * chaque mot-clé déclenche un relevé par semaine.
 */
export function motsClesMax(planId: string): number {
  return PLANS.find((p) => p.id === planId)?.maxKeywords ?? 1;
}

/** Un mot-clé suivi et ce que ses relevés ont mesuré. */
export interface SuiviMotCle {
  motCle: string;
  /** `null` tant que le premier relevé n'a pas été fait. */
  releve: { le: string; points: GeoPoint[] } | null;
  /** Plus récent d'abord, le relevé affiché compris. */
  historique: { le: string; visibles: number; total: number; meilleure: number | null }[];
}

export interface GoogleProfile {
  business_name: string;
  city: string;
  keyword: string;
  ai_auto_reply: boolean;
  google_connected: boolean;
  best_rank: number;
}

export interface GeoPoint {
  /** Repère de la grille, ligne/colonne : A1 → C3. */
  label: string;
  /** Quartier correspondant, pour que l'artisan situe le point. */
  area: string;
  /** Coordonnées du point de scan — choisies par MapArtisans, pas issues de Google. */
  latitude: number;
  longitude: number;
  /** Position sur Google Maps. null = fiche introuvable dans les résultats. */
  position: number | null;
  /**
   * place_id de la fiche classée 1re ici. null quand l'artisan l'est lui-même.
   *
   * CONFORMITÉ — on stocke l'identifiant, jamais le nom. Les conditions de la
   * Google Maps Platform n'exemptent des restrictions de mise en cache que le
   * place_id : noms, notes et avis doivent être demandés en direct à
   * l'affichage, pas conservés en base. Voir resolveCompetitorName().
   */
  top_competitor_place_id: string | null;
}

export interface GeoGrid {
  keyword: string;
  scan_date: string;
  points: GeoPoint[]; // 9 points, ligne par ligne
}

/**
 * Position Google Maps → statut visuel.
 *
 * La règle vient du fonctionnement du Local Pack : Google n'affiche que les
 * trois premiers résultats sans que l'utilisateur ait à dérouler la liste.
 * Au-delà, la fiche existe mais n'est pas vue.
 *
 *   1        → top1  : première place, captation maximale
 *   2 – 3    → top3  : visible dans le Local Pack
 *   4 – 10   → warn  : première page, mais masquée — génère peu d'appels
 *   > 10 / null → bad : hors radar
 *
 * `null` (fiche non trouvée) est traité comme « pire que 10 », et non comme une
 * donnée manquante : pour l'artisan, être introuvable et être 40e reviennent
 * au même.
 */
export function getGridStatus(position: number | null): "top1" | "top3" | "warn" | "bad" {
  if (position === null || position > 10) return "bad";
  if (position === 1) return "top1";
  if (position <= 3) return "top3";
  return "warn";
}

export interface WeekStats {
  week_start: string;
  week_end: string;
  calls_generated: number;
  directions_generated: number;
  best_rank: number;
  best_keyword: string;
}

export interface Review {
  id: string;
  reviewer_name: string;
  rating: 1 | 2 | 3 | 4 | 5;
  comment: string;
  status: ReviewStatus;
  ai_reply_draft: string;
  reply_text: string | null;
  review_date: string;
}

export interface Post {
  id: string;
  content: string;
  topic_tag: string;
  status: PostStatus;
  scheduled_at: string;
}

export interface QrCode {
  label: string;
  scans_count: number;
  code_slug: string;
  /**
   * place_id Google de la fiche — c'est LUI qui construit le lien d'avis, pas
   * le google_location_id de l'API Business Profile (voir lib/server/qr.ts).
   * null tant que l'artisan n'a pas connecté sa fiche.
   */
  place_id: string | null;
}

export interface CompetitorFlag {
  id: string;
  flagged_name: string;
  reason: FlagReason;
  status: "detected" | "pending_review" | "submitted" | "rejected";
}

export const REASON_LABEL: Record<FlagReason, string> = {
  keyword_stuffing: "Nom de fiche bourré de mots-clés",
  duplicate: "Fiche en doublon",
  fake_address: "Adresse non vérifiable",
};

export const company: Company = {
  id: "c-001",
  company_name: "Dupont Plomberie",
  trade_type: "plombier",
  country: "FR",
  currency: "CHF",
  plan_id: "basique",
  subscription_status: "active",
  plan_amount: 49,
  periode: "mois",
  payment_failed_at: null,
  grace_period_ends_at: null,
  canceled_at: null,
};

/**
 * Variantes d'abonnement pour démontrer les états non-nominaux.
 * Atteignables via ?status=past_due et ?status=canceled — voir README.
 */
export const companyVariants: Record<string, Company> = {
  past_due: {
    ...company,
    subscription_status: "past_due",
    payment_failed_at: "2026-08-19",
    grace_period_ends_at: "2026-09-02",
  },
  canceled: {
    ...company,
    subscription_status: "canceled",
    canceled_at: "2026-08-12",
  },
  trialing: { ...company, subscription_status: "trialing" },
};

/** Formate une date ISO en toutes lettres : « 2 septembre ». */
export function formatDay(iso: string) {
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
}

export const googleProfile: GoogleProfile = {
  business_name: "Dupont Plomberie",
  city: "Lyon",
  keyword: "Plombier Lyon 3",
  ai_auto_reply: true,
  google_connected: true,
  best_rank: 2,
};

// Positions relevées point par point. Les couleurs ne sont plus stockées :
// elles se déduisent de la position via getGridStatus(), pour que la règle
// reste au même endroit que sa documentation.
//
// Aucune position au-delà de 10 : le relevé ne lit que les dix premiers résultats
// (voir places.ts). L'exemple a longtemps montré une 14e et une 22e place que
// l'artisan n'aurait jamais retrouvées dans son propre tableau.
export const geoGrid: GeoGrid = {
  keyword: "Plombier Lyon 3",
  scan_date: "2026-08-21",
  points: [
    { label: "A1", area: "Préfecture",   latitude: 45.7640, longitude: 4.8450, position: 1,    top_competitor_place_id: null },
    { label: "A2", area: "Part-Dieu",    latitude: 45.7605, longitude: 4.8570, position: 3,    top_competitor_place_id: "ChIJ_demo_rapide" },
    { label: "A3", area: "Villeurbanne", latitude: 45.7680, longitude: 4.8790, position: 7,    top_competitor_place_id: "ChIJ_demo_sos" },
    { label: "B1", area: "Guillotière",  latitude: 45.7530, longitude: 4.8420, position: 2,    top_competitor_place_id: "ChIJ_demo_rapide" },
    { label: "B2", area: "Montchat",     latitude: 45.7510, longitude: 4.8680, position: 3,    top_competitor_place_id: "ChIJ_demo_sos" },
    { label: "B3", area: "Bron",         latitude: 45.7420, longitude: 4.9110, position: null, top_competitor_place_id: "ChIJ_demo_bron" },
    { label: "C1", area: "Jean Macé",    latitude: 45.7450, longitude: 4.8410, position: 6,    top_competitor_place_id: "ChIJ_demo_sos" },
    { label: "C2", area: "Monplaisir",   latitude: 45.7390, longitude: 4.8720, position: null, top_competitor_place_id: "ChIJ_demo_allo" },
    { label: "C3", area: "Vénissieux",   latitude: 45.7200, longitude: 4.8850, position: null, top_competitor_place_id: "ChIJ_demo_allo" },
  ],
};

/**
 * Résout un place_id en nom d'établissement.
 *
 * En production, ceci DOIT être un appel Places au moment de l'affichage
 * (Place Details, champ displayName), et non une lecture en base : les
 * conditions de la Google Maps Platform interdisent de conserver les noms
 * d'établissement, alors qu'elles autorisent le place_id sans limite de durée.
 *
 * Ici, un dictionnaire tient lieu de réponse d'API pour faire tourner le
 * prototype sans clé. La signature reste asynchrone-compatible pour que le
 * remplacement n'oblige pas à retoucher les appelants.
 */
const DEMO_PLACE_NAMES: Record<string, string> = {
  ChIJ_demo_rapide: "Plomberie Rapide SARL",
  ChIJ_demo_sos: "SOS Plomberie Rhône",
  ChIJ_demo_bron: "Bron Dépannage Sanitaire",
  ChIJ_demo_allo: "Allo Plombier 69",
};

export function resolveCompetitorName(placeId: string | null): string | null {
  if (!placeId) return null;
  return DEMO_PLACE_NAMES[placeId] ?? null;
}

export const weekStats: WeekStats = {
  week_start: "2026-08-17",
  week_end: "2026-08-21",
  calls_generated: 14,
  directions_generated: 4,
  best_rank: 2,
  best_keyword: "Plombier Lyon 3",
};

export const initialReviews: Review[] = [
  {
    id: "r-1",
    reviewer_name: "Camille R.",
    rating: 5,
    comment: "Intervention rapide un dimanche soir, tarif honnête. Je recommande.",
    status: "published",
    ai_reply_draft:
      "Merci beaucoup pour votre confiance, Camille — ravis d'avoir pu intervenir rapidement pour ce dépannage à Lyon !",
    reply_text:
      "Merci beaucoup pour votre confiance, Camille — ravis d'avoir pu intervenir rapidement pour ce dépannage à Lyon !",
    review_date: "2026-08-20",
  },
  {
    id: "r-2",
    reviewer_name: "Marc T.",
    rating: 4,
    comment: "Bon travail, un peu en retard sur l'horaire annoncé.",
    status: "published",
    ai_reply_draft:
      "Merci pour votre retour Marc, on prend note du délai pour muscler notre créneau d'intervention.",
    reply_text:
      "Merci pour votre retour Marc, on prend note du délai pour muscler notre créneau d'intervention.",
    review_date: "2026-08-18",
  },
  {
    id: "r-3",
    reviewer_name: "Sophie L.",
    rating: 2,
    comment: "Devis final plus élevé que ce qui avait été annoncé au téléphone.",
    status: "needs_review",
    ai_reply_draft:
      "Bonjour Sophie, nous sommes désolés pour ce désagrément. Pourriez-vous nous contacter directement au 04 xx xx xx xx pour qu'on regarde ça ensemble ?",
    reply_text: null,
    review_date: "2026-08-19",
  },
  {
    id: "r-4",
    reviewer_name: "Julien P.",
    rating: 5,
    comment: "Parfait, comme d'habitude.",
    status: "published",
    ai_reply_draft: "Merci Julien, toujours un plaisir d'intervenir chez vous à Lyon !",
    reply_text: "Merci Julien, toujours un plaisir d'intervenir chez vous à Lyon !",
    review_date: "2026-08-15",
  },
];

export const posts: Post[] = [
  {
    id: "p-1",
    content:
      "Purgez vos radiateurs avant l'hiver à Lyon — un geste simple qui évite bien des pannes de chauffage cet hiver.",
    topic_tag: "saison_hiver",
    status: "published",
    scheduled_at: "2026-08-15",
  },
  {
    id: "p-2",
    content: "Fuite d'eau ce week-end ? Dupont Plomberie répond 24/7 sur Lyon et sa périphérie.",
    topic_tag: "urgence_weekend",
    status: "published",
    scheduled_at: "2026-08-08",
  },
  {
    id: "p-3",
    content: "Prochain post en préparation — publication prévue vendredi.",
    topic_tag: "generique",
    status: "scheduled",
    scheduled_at: "2026-08-28",
  },
];

export const qrCode: QrCode = {
  label: "Camionnette",
  scans_count: 32,
  code_slug: "dupont-plomberie-van",
  // place_id de démonstration : celui du siège de Google à Sydney, utilisé
  // partout dans la documentation Places. Remplacé par la vraie valeur dès que
  // l'OAuth résout la fiche de l'artisan.
  place_id: "ChIJN1t_tDeuEmsRUsoyG83frY4",
};


export const competitorFlags: CompetitorFlag[] = [
  {
    id: "cf-1",
    flagged_name: '"Plombier Lyon Urgence 24/7 Pas Cher Réparation"',
    reason: "keyword_stuffing",
    status: "pending_review",
  },
  {
    id: "cf-2",
    flagged_name: 'Fiche dupliquée — même adresse que "Plomberie Rapide SARL"',
    reason: "duplicate",
    status: "pending_review",
  },
];
