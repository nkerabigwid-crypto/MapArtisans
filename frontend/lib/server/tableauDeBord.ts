// PAS de `import "server-only"` : même raison que les autres modules de
// lib/server/ — voir la note détaillée dans ai/openai.ts.
import type { EtapePreparation } from "@/lib/ficheInfos";
import { jetonFiche } from "@/lib/server/avis/jeton";
import { etapePreparation } from "@/lib/server/fiche/preparation";
import { etapeAvis, type EtapeAvis } from "@/lib/server/reviewPolicy";
import { getRepo } from "@/lib/server/repo";
import { resolveTradeOrDefault } from "@/lib/trades";
import { PLANS, assistantInclus, motsClesMax } from "@/lib/data";
import { accesAutorise, messageBlocage } from "@/lib/server/essai";
import { autoriserEnvoi, messageApproche } from "@/lib/server/sms/quota";
import { disparitionConfirmee } from "@/lib/server/google/avis";
import { googleOuvert } from "@/lib/server/google/oauth";
import { suiviDesPositions } from "@/lib/server/tracking/suivi";
import { etatVisibiliteIa } from "@/lib/server/tracking/suiviVisibiliteIa";
import type {
  AvisDisparu,
  Company,
  GoogleProfile,
  Review,
  Post,
  QrCode,
  PlanId,
  Country,
  EtatAssistant,
  EtatVisibiliteIa,
  SuiviMotCle,
} from "@/lib/data";

/**
 * Données réelles du tableau de bord.
 *
 * CE MODULE EXISTE PARCE QUE L'ÉCRAN MENTAIT
 *
 * Le tableau de bord affichait « Dupont Plomberie, Lyon », ses avis, sa
 * Geo-Grid et ses publications — pour TOUT LE MONDE. Un artisan qui venait de
 * s'inscrire voyait l'activité d'une entreprise fictive française à la place de
 * la sienne, et pouvait légitimement croire que son compte était mélangé avec
 * celui d'un autre.
 *
 * L'ÉTAT VIDE EST LE CAS NORMAL, PAS UNE ERREUR
 *
 * Tant que l'accès à l'API Google n'est pas accordé, aucun artisan n'a de fiche
 * rattachée : ni avis, ni position, ni publication. Cet écran doit donc être
 * juste et lisible avec zéro donnée — c'est l'état dans lequel se trouveront
 * tous les premiers clients, et le seul qu'ils verront au moment de décider
 * s'ils gardent l'abonnement.
 */

export interface RendezVousAffiche {
  id: string;
  clientName: string;
  clientPhone: string;
  requestedAt: string;
  details: string | null;
  status: "confirmed" | "honored" | "canceled";
}

export interface ClientAffiche {
  phone: string;
  name: string | null;
  dernierAvisDemande: string | null;
  dernierRendezVous: string | null;
  /** Demande d'avis automatique en attente. */
  avisPrevuLe: string | null;
  /** Pourquoi la dernière demande automatique n'est pas partie. */
  avisNonEnvoye: string | null;
  desabonne: boolean;
}

export interface DonneesTableauDeBord {
  company: Company;
  /** Identifiant interne de la fiche, requis par les routes API. `null` sans fiche. */
  profileId: string | null;
  profile: GoogleProfile | null;
  reviews: Review[];
  /** Absents de Google depuis plus d'un jour. */
  avisDisparus: AvisDisparu[];
  posts: Post[];
  qrCode: QrCode | null;
  rendezVous: RendezVousAffiche[];
  clients: ClientAffiche[];
  /** Mots-clés suivis, le principal en premier. Vide sans fiche. */
  suivi: SuiviMotCle[];
  /** Combien la formule permet d'en suivre. */
  motsClesMax: number;
  /** L'IA cite-t-elle l'entreprise ? `null` si la formule ne le comprend pas. */
  visibiliteIa: EtatVisibiliteIa | null;
  /** La demande d'avis part-elle toute seule après un rendez-vous honoré ? */
  avisAutomatique: boolean;
  /** Le client nous a confié la publication de ses réponses. */
  avisGeres: boolean;
  /** Adresse Google à ajouter comme gestionnaire. `null` tant qu'elle n'est pas fixée. */
  emailGestion: string | null;
  /** La fiche que nous préparons. `null` tant qu'aucun mois n'est payé. */
  preparation: { etape: EtapePreparation; lien: string } | null;
  assistant: EtatAssistant;
  /** `true` tant qu'aucune fiche Google n'est rattachée. */
  sansFiche: boolean;
  /** Jours d'essai restants. `null` hors essai (abonné, ou essai terminé). */
  joursEssai: number | null;
  /** Le produit travaille-t-il pour ce compte ? */
  accesOuvert: boolean;
  /** Message à afficher quand l'accès est fermé. */
  messageAcces: string | null;
  /**
   * Avertissement de plafond SMS, à partir de 80 % de consommation.
   *
   * `null` en dessous : un compteur affiché en permanence transformerait un
   * plafond que presque personne n'atteint en préoccupation quotidienne.
   */
  messageQuotaSms: string | null;
  /**
   * La connexion au compte Google est-elle ouverte ?
   *
   * Voir googleOuvert. Fermée, la fiche se rattache par son nom et sa ville :
   * tout fonctionne, sauf la lecture des avis et la publication. Proposer un
   * bouton Google qui échoue au retour serait pire que ne rien proposer.
   */
  googleDisponible: boolean;
  /** `true` pour un administrateur : affiche l'accès à la console. */
  estAdmin: boolean;
}

const STATUT_AVIS: Record<EtapeAvis, Review["status"]> = {
  a_valider: "needs_review",
  a_publier: "approved",
  en_ligne: "published",
  sans_reponse: "no_reply",
};

function versDateIso(d: Date | null): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

export async function chargerTableauDeBord(
  userId: string,
): Promise<DonneesTableauDeBord | null> {
  const repo = getRepo();

  const utilisateur = await repo.findUserById(userId);
  const estAdmin = utilisateur?.role === "admin";

  const entreprise = await repo.findCompanyForUser(userId);
  // Un utilisateur sans entreprise ne devrait pas exister : l'inscription crée
  // les deux. Le cas signale une donnée incohérente, pas un état d'attente —
  // on le remonte plutôt que d'inventer une entreprise vide.
  if (!entreprise) return null;

  const plan = PLANS.find((p) => p.id === entreprise.planId);

  /*
   * L'accès est décidé ICI, une fois, et transmis à l'écran. Le recalculer
   * dans chaque vue laisserait un jour l'une d'elles l'oublier — et une vue
   * qui affiche les données d'un essai expiré offre gratuitement ce qu'on
   * facture.
   */
  const verdict = accesAutorise({
    subscriptionStatus: entreprise.subscriptionStatus,
    trialEndsAt: entreprise.trialEndsAt,
    gracePeriodEndsAt: entreprise.gracePeriodEndsAt,
  });

  const company: Company = {
    id: entreprise.id,
    company_name: entreprise.companyName,
    trade_type: entreprise.tradeType,
    country: entreprise.country as Country,
    currency: "CHF",
    plan_id: entreprise.planId as PlanId,
    subscription_status: entreprise.subscriptionStatus,
    // Le montant vient de la COLONNE, pas du catalogue : un client garde le
    // tarif auquel il a souscrit même si la grille change ensuite.
    plan_amount: entreprise.planAmount || plan?.amount || 0,
    periode: entreprise.periode,
    payment_failed_at: versDateIso(entreprise.paymentFailedAt),
    grace_period_ends_at: versDateIso(entreprise.gracePeriodEndsAt),
    canceled_at: versDateIso(entreprise.canceledAt),
  };

  /*
   * Consommation SMS du mois. Le signal existait dans quota.ts depuis sa
   * création et n'était affiché nulle part : l'artisan heurtait le plafond
   * sans avertissement, en pleine journée de chantier.
   */
  const smsEnvoyes = await repo.compterSmsDuMois(entreprise.id);
  const quota = autoriserEnvoi(entreprise.planId, smsEnvoyes, "demande-avis");
  const messageQuotaSms = quota.proche
    ? messageApproche(entreprise.planId, smsEnvoyes)
    : null;

  const inclus = assistantInclus(entreprise.planId);
  // Montrée aux seuls clients connectés, jamais sur le site public.
  const emailGestion = process.env.GOOGLE_GESTION_EMAIL?.trim() || null;
  const prep = await repo.getPreparationFiche(entreprise.id);
  const preparation = prep && {
    etape: etapePreparation(prep),
    lien: `/fiche/${jetonFiche(entreprise.id)}`,
  };
  const fiches = await repo.listProfilesForUser(userId);
  const fiche = fiches[0] ?? null;

  if (!fiche) {
    return {
      company,
      profileId: null,
      profile: null,
      reviews: [],
      avisDisparus: [],
      posts: [],
      qrCode: null,
      rendezVous: [],
      clients: [],
      suivi: [],
      motsClesMax: motsClesMax(entreprise.planId),
      visibiliteIa: null,
      avisAutomatique: true,
      avisGeres: false,
      emailGestion,
      preparation,
      assistant: { inclus, actif: false, questionsOuvertes: 0 },
      sansFiche: true,
      joursEssai: verdict.joursRestants,
      accesOuvert: verdict.ok,
      messageAcces: !verdict.ok && verdict.motif ? messageBlocage(verdict.motif) : null,
      googleDisponible: googleOuvert(utilisateur?.email),
      messageQuotaSms,
      estAdmin,
    };
  }

  const [avis, disparus, publications, rdv, clients, suivi, reglages, faq, visibiliteIa] = await Promise.all([
    repo.listReviewsForProfile(fiche.id),
    repo.listerAvisDisparus(fiche.id),
    repo.listerPosts(fiche.id),
    repo.listerRendezVous(fiche.id),
    repo.listerClients(fiche.id),
    suiviDesPositions(repo, fiche.id, entreprise.planId),
    repo.findAssistantSettingsForUser(userId, fiche.id),
    repo.listerFaqAssistant(fiche.id),
    etatVisibiliteIa(repo, fiche, entreprise),
  ]);

  const profile: GoogleProfile = {
    business_name: fiche.businessName,
    city: fiche.city,
    keyword:
      suivi[0]?.motCle ??
      `${resolveTradeOrDefault(entreprise.tradeType).court} ${fiche.city}`.trim(),
    ai_auto_reply: fiche.aiAutoReply,
    google_connected: Boolean(fiche.googleConnecteLe),
    google_coupe: Boolean(fiche.googleCoupeLe),
    google_lus_le: fiche.googleAvisLusLe?.toISOString() ?? null,
    best_rank: suivi[0]?.historique[0]?.meilleure ?? 0,
  };

  return {
    company,
    profileId: fiche.id,
    profile,
    reviews: avis.map(
      (r): Review => ({
        id: r.id,
        reviewer_name: r.reviewerName ?? "Client Google",
        rating: r.rating,
        comment: r.comment ?? "",
        // `pending` côté base signifie « réponse à valider » côté écran.
        status: STATUT_AVIS[etapeAvis(r)],
        ai_reply_draft: r.aiReplyDraft ?? "",
        reply_text: r.replyText,
        review_date: r.avisLe?.toISOString() ?? "",
        refusee_google: Boolean(r.refuseeGoogleLe),
      }),
    ),
    avisDisparus: disparus
      .filter((r) => disparitionConfirmee(r, fiche.googleAvisLusLe))
      .map((r) => ({
        id: r.id,
        reviewer_name: r.reviewerName ?? "Client Google",
        rating: r.rating,
        comment: r.comment ?? "",
        disparu_le: r.disparuLe!.toISOString(),
      })),
    posts: publications.map(
      (p): Post => ({
        id: p.id,
        content: p.content,
        topic_tag: p.topicTag ?? "generique",
        status: p.status,
        scheduled_at: p.scheduledAt.toISOString().slice(0, 10),
      }),
    ),
    rendezVous: rdv.map((r) => ({
      id: r.id,
      clientName: r.clientName,
      clientPhone: r.clientPhone,
      // Sérialisé en ISO : une Date ne traverse pas la frontière serveur/client
      // sans être transformée, et un format localisé côté serveur figerait la
      // langue du navigateur de l'artisan.
      requestedAt: r.requestedAt.toISOString(),
      details: r.details,
      status: r.status,
    })),
    clients: clients.map((c) => ({
      phone: c.phone,
      name: c.name,
      dernierAvisDemande: c.dernierAvisDemande?.toISOString() ?? null,
      dernierRendezVous: c.dernierRendezVous?.toISOString() ?? null,
      avisPrevuLe: c.avisPrevuLe?.toISOString() ?? null,
      avisNonEnvoye: c.avisNonEnvoye,
      desabonne: c.desabonne,
    })),
    qrCode: fiche.placeId
      ? {
          label: "Votre QR code",
          scans_count: 0,
          code_slug: fiche.id,
          place_id: fiche.placeId,
        }
      : null,
    suivi,
    motsClesMax: motsClesMax(entreprise.planId),
    visibiliteIa,
    avisAutomatique: fiche.avisAutomatique,
    avisGeres: Boolean(fiche.gestionnaireDepuis || fiche.googleConnecteLe),
    emailGestion,
    preparation,
    assistant: {
      inclus,
      actif: inclus && Boolean(reglages?.isActive),
      questionsOuvertes: inclus ? faq.filter((f) => !f.reponse).length : 0,
    },
    sansFiche: false,
    joursEssai: verdict.joursRestants,
    accesOuvert: verdict.ok,
    messageAcces: !verdict.ok && verdict.motif ? messageBlocage(verdict.motif) : null,
    googleDisponible: googleOuvert(utilisateur?.email),
    messageQuotaSms,
    estAdmin,
  };
}
