// PAS de `import "server-only"` : importé par workers/, hors du bundler Next.
import { Pool, type PoolClient } from "pg";
import { hashPassword } from "./password";
import type { MagicLinkRecord } from "./magicLink";
import type { AgencyBrandingRecord } from "./branding";
import type {
  AssistantSettingsRecord,
  FaqAssistantRecord,
  EssaiARappeler,
  ClientRecord,
  RendezVousRecord,
  StatistiquesAdmin,
  PostRecord,
  FactureRecord,
  CompanyRecord,
  GoogleProfileRecord,
  Repo,
  ReviewRecord,
  UserRecord,
  WeeklyStatsRecord,
  PreparationFiche,
} from "./repo";
import { AVIS_RECENTS_MS, PREFIXE_AVIS_SAISI, normalizeEmail } from "./repo";
import { genererWidgetKey } from "./assistant/access";
import type { ChampsAvis } from "./google/avis";
import { idSansAcces } from "./google/identifiant";
import { PLANS, lirePeriode, prixParMoisCentimes } from "@/lib/data";
import { DELAI_IMPAYE_JOURS } from "./essai";

/**
 * Dépôt PostgreSQL — l'implémentation de production.
 *
 * Le dépôt en mémoire reste utilisé en développement et dans les tests ; c'est
 * l'interface `Repo` qui garantit que les deux sont interchangeables. Cette
 * séparation a été posée dès le départ précisément pour ce moment.
 *
 * DEUX RÈGLES QUE CE FICHIER DOIT TENIR
 *
 * 1. **Le filtre par propriétaire est DANS la requête.** `findProfileForUser`
 *    ne charge pas une fiche pour la comparer ensuite : la jointure elle-même
 *    exclut ce qui n'appartient pas à l'utilisateur. Une vérification faite
 *    après coup finit toujours par être oubliée dans une route.
 *
 * 2. **Aucune requête sans paramètre lié.** Toutes les valeurs passent par $1,
 *    $2… Une seule concaténation de chaîne suffirait à ouvrir une injection
 *    SQL sur une base qui contient les jetons Google de tous les clients.
 */

let pool: Pool | null = null;

export function getPool(): Pool {
  if (pool) return pool;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL absente. Aucun repli silencieux vers le dépôt en mémoire " +
        "n'est prévu : il donnerait une application qui semble fonctionner et " +
        "perd tout au premier redémarrage.",
    );
  }
  pool = new Pool({
    connectionString,
    // 10 connexions : au-delà, les deux workers et le serveur web épuiseraient
    // les 100 connexions par défaut de PostgreSQL sous charge.
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
  return pool;
}

/** Ferme le pool. Utile aux tests, et à un arrêt propre des workers. */
export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

async function q<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
  client?: PoolClient,
): Promise<T[]> {
  const r = await (client ?? getPool()).query(sql, params);
  return r.rows as T[];
}

/**
 * Exécute plusieurs écritures en tout-ou-rien.
 *
 * `q` acceptait déjà un client depuis l'origine, mais rien ne s'en servait :
 * aucune opération n'écrivait dans deux tables à la fois. Le relevé de position
 * est la première — la ligne d'historique et l'horodatage du mot-clé doivent
 * tomber ensemble, sinon le planificateur rejoue ou saute.
 *
 * Le client est TOUJOURS rendu au pool, y compris après une erreur : une
 * connexion perdue à chaque échec épuiserait les dix disponibles.
 */
async function enTransaction<T>(
  travail: (executer: (sql: string, params?: unknown[]) => Promise<unknown[]>) => Promise<T>,
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const resultat = await travail((sql, params) => q(sql, params, client));
    await client.query("COMMIT");
    return resultat;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// --- Conversions ligne → enregistrement -------------------------------------
// Les colonnes sont en snake_case, les enregistrements en camelCase. La
// conversion est explicite plutôt qu'automatique : une correspondance devinée
// masque les écarts de schéma au lieu de les faire échouer visiblement.

/* eslint-disable @typescript-eslint/no-explicit-any */
function versUtilisateur(r: any): UserRecord {
  return {
    id: r.id,
    email: r.email,
    passwordHash: r.password_hash,
    role: r.role,
    phoneNumber: r.phone_number ?? null,
  };
}

function versRendezVous(r: any): RendezVousRecord {
  return {
    id: r.id,
    googleProfileId: r.google_profile_id,
    clientName: r.client_name,
    clientPhone: r.client_phone,
    clientEmail: r.client_email ?? null,
    requestedAt: r.requested_at,
    details: r.details ?? null,
    status: r.status,
  };
}

function versPost(r: any): PostRecord {
  return {
    id: r.id,
    googleProfileId: r.google_profile_id,
    content: r.content,
    topicTag: r.topic_tag ?? null,
    scheduledAt: r.scheduled_at,
    status: r.status,
    createdAt: r.created_at,
  };
}

function versReglagesAssistant(r: any): AssistantSettingsRecord {
  return {
    googleProfileId: r.google_profile_id,
    widgetKey: r.widget_key,
    // Champ texte séparé par des virgules en base. Filtré : une virgule finale
    // produirait une origine vide, qui correspondrait à un `Origin` absent.
    allowedOrigins: String(r.allowed_origins ?? "")
      .split(",")
      .map((o: string) => o.trim())
      .filter(Boolean),
    faqContext: r.faq_context ?? null,
    widgetColor: r.widget_color,
    dailyMessageLimit: Number(r.daily_message_limit),
    isActive: Boolean(r.is_active),
    siteUrl: r.site_url ?? null,
    siteTexte: r.site_texte ?? null,
    sitePages: Number(r.site_pages ?? 0),
    siteLuLe: r.site_lu_le ?? null,
  };
}

function versFacture(r: any): FactureRecord {
  return {
    numero: r.numero,
    userId: r.user_id,
    clientNom: r.client_nom,
    clientEmail: r.client_email ?? null,
    designation: r.designation,
    montantCentimes: Number(r.montant_centimes),
    devise: r.devise,
    tvaIde: r.tva_ide ?? null,
    emiseLe: r.emise_le,
    payeeLe: r.payee_le ?? null,
  };
}

function versFiche(r: any): GoogleProfileRecord {
  return {
    id: r.id,
    companyId: r.company_id,
    googleLocationId: r.google_location_id,
    placeId: r.place_id ?? null,
    businessName: r.business_name,
    city: r.city ?? "",
    aiAutoReply: r.ai_auto_reply,
    googleAccessTokenEnc: r.google_access_token ?? null,
    // NUMERIC revient en chaine depuis pg : sans Number(), la grille se
    // construirait sur des concatenations au lieu d'additions.
    latitude: r.latitude == null ? null : Number(r.latitude),
    longitude: r.longitude == null ? null : Number(r.longitude),
    avisAutomatique: r.auto_review_request ?? true,
    gestionnaireDepuis: r.gestionnaire_depuis ?? null,
    googleConnecteLe: r.google_connecte_le ?? null,
    googleAvisLusLe: r.google_avis_lus_le ?? null,
    googleCoupeLe: r.google_coupe_le ?? null,
    creeLe: r.created_at ?? null,
  } as GoogleProfileRecord;
}

function versEntreprise(r: any): CompanyRecord {
  return {
    id: r.id,
    userId: r.user_id,
    companyName: r.company_name,
    tradeType: r.trade_type ?? "",
    planId: r.plan_id ?? "basique",
    country: r.country ?? "CH",
    planAmount: Number(r.plan_amount ?? 0),
    periode: lirePeriode(r.periode_facturation),
    stripeCustomerId: r.stripe_customer_id ?? null,
    stripeSubscriptionId: r.stripe_subscription_id ?? null,
    subscriptionStatus: r.subscription_status ?? "trialing",
    paymentFailedAt: r.payment_failed_at ?? null,
    gracePeriodEndsAt: r.grace_period_ends_at ?? null,
    canceledAt: r.canceled_at ?? null,
    arretSignaleLe: r.arret_signale_le ?? null,
    trialEndsAt: r.trial_ends_at ?? null,
    trialStartedAt: r.trial_started_at ?? null,
  } as CompanyRecord;
}

const PREPARATION = `SELECT p.*, c.user_id, c.company_name, c.plan_id,
       c.subscription_status, c.trial_ends_at, c.grace_period_ends_at
  FROM preparations_fiche p JOIN companies c ON c.id = p.company_id`;

function versPreparation(r: any): PreparationFiche {
  return {
    companyId: r.company_id,
    userId: r.user_id,
    companyName: r.company_name,
    planId: r.plan_id ?? "basique",
    demandeeLe: r.demandee_le,
    infos: r.infos ?? null,
    infosLe: r.infos_le ?? null,
    preteLe: r.prete_le ?? null,
    subscriptionStatus: r.subscription_status,
    trialEndsAt: r.trial_ends_at ?? null,
    gracePeriodEndsAt: r.grace_period_ends_at ?? null,
  };
}

function versAvis(r: any): ReviewRecord {
  return {
    id: r.id,
    googleProfileId: r.google_profile_id,
    googleReviewId: r.google_review_id,
    reviewerName: r.reviewer_name ?? null,
    rating: r.rating,
    comment: r.comment ?? null,
    aiReplyDraft: r.ai_reply_draft ?? null,
    replyText: r.reply_text ?? null,
    status: r.status,
    demandeLe: r.demande_le ?? null,
    accordLe: r.accord_le ?? null,
    refusLe: r.refus_le ?? null,
    avisLe: r.review_date ?? null,
    envoyeeLe: r.envoyee_le ?? null,
    refuseeGoogleLe: r.refusee_google ?? null,
    disparuLe: r.disparu_le ?? null,
    disparuAnnonceLe: r.disparu_annonce_le ?? null,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export const pgRepo: Repo = {
  async findUserByEmail(email) {
    const r = await q("SELECT * FROM users WHERE email = $1", [normalizeEmail(email)]);
    return r[0] ? versUtilisateur(r[0]) : null;
  },

  async findUserById(id) {
    const r = await q("SELECT * FROM users WHERE id = $1", [id]);
    return r[0] ? versUtilisateur(r[0]) : null;
  },

  async createUser(email, password) {
    const r = await q(
      `INSERT INTO users (email, password_hash, role)
       VALUES ($1, $2, 'artisan')
       RETURNING *`,
      [normalizeEmail(email), await hashPassword(password)],
    );
    return versUtilisateur(r[0]);
  },

  async setUserPhone(userId, phoneNumber) {
    const r = await q("UPDATE users SET phone_number = $2 WHERE id = $1 RETURNING id", [
      userId,
      phoneNumber,
    ]);
    if (r.length === 0) throw new Error(`Utilisateur introuvable : ${userId}`);
  },

  async createCompany(input) {
    // `country` et `currency` sont contraints en base (migrations 004 et 009) :
    // un pays hors liste ou une devise autre que CHF fait échouer l'insertion
    // plutôt que d'enregistrer une facturation impossible.
    const r = await q(
      /*
       * `trial_ends_at` reste NULL — migration 026.
       *
       * L'essai ne démarre PAS à l'inscription mais au rattachement de la
       * fiche Google. Tant qu'elle n'est pas branchée, le produit ne fait rien
       * pour l'artisan : ni avis, ni position, ni rapport. Lui décompter ses
       * quatorze jours pendant qu'il attend l'accès à l'API Google reviendrait
       * à lui vendre l'attente.
       *
       * `demarrerEssaiSiPremiereFiche` posera les deux dates d'un coup.
       * `plan_amount` porte le tarif du palier d'entrée, celui qui
       * s'appliquera à la conversion.
       */
      `INSERT INTO companies
         (user_id, company_name, trade_type, country, currency, plan_id,
          plan_amount, subscription_status)
       VALUES ($1, $2, $3, $4, 'CHF', 'basique', 49, 'trialing')
       RETURNING *`,
      [input.userId, input.companyName, input.tradeType, input.country],
    );
    return versEntreprise(r[0]);
  },

  async findCompanyForUser(userId) {
    const r = await q(
      "SELECT * FROM companies WHERE user_id = $1 ORDER BY created_at LIMIT 1",
      [userId],
    );
    return r[0] ? versEntreprise(r[0]) : null;
  },

  async upsertGoogleProfile(input) {
    // Le conflit porte sur google_location_id, qui est UNIQUE : reconnecter une
    // fiche met à jour l'existante au lieu d'en créer une seconde, et
    // l'historique d'avis rattaché reste en place.
    //
    // ai_auto_reply est volontairement ABSENT du SET : c'est un réglage de
    // l'artisan, et une reconnexion ne doit pas le remettre à sa valeur par
    // défaut, ce qui réactiverait des réponses qu'il avait coupées.
    //
    // Le jeton de rafraîchissement n'est écrasé que si Google en renvoie un :
    // il n'est émis qu'à la première autorisation, et COALESCE évite de
    // remplacer un jeton durable valide par NULL.
    /*
     * Une fiche retrouvée par nom et ville porte un identifiant provisoire. Le
     * jour où Google ouvre l'accès, elle doit RECEVOIR le vrai identifiant, pas
     * être doublée : sinon clients, relevés et rendez-vous resteraient sur
     * l'ancienne et l'artisan retrouverait un tableau de bord vide.
     *
     * Le place_id doit être le même — un compte Google peut gérer plusieurs
     * établissements, et seul celui-là est le bon.
     */
    if (input.placeId) {
      await q(
        `UPDATE google_profiles SET google_location_id = $2
          WHERE company_id = $1 AND google_location_id = $3 AND place_id = $4
            AND $2 <> $3
            AND NOT EXISTS (SELECT 1 FROM google_profiles WHERE google_location_id = $2)`,
        [input.companyId, input.googleLocationId, idSansAcces(input.companyId), input.placeId],
      );
    }
    const r = await q(
      `INSERT INTO google_profiles
         (company_id, google_location_id, place_id, business_name, address, city,
          latitude, longitude, google_access_token, google_refresh_token)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (google_location_id) DO UPDATE SET
         company_id           = EXCLUDED.company_id,
         -- COALESCE : Google ne publie pas toujours le Place ID sur une fiche
         -- récente. Une reconnexion ne doit pas effacer celui déjà obtenu, sans
         -- quoi les liens d'avis déjà imprimés en QR code cesseraient de viser.
         place_id             = COALESCE(EXCLUDED.place_id, google_profiles.place_id),
         business_name        = EXCLUDED.business_name,
         address              = EXCLUDED.address,
         city                 = EXCLUDED.city,
         latitude             = EXCLUDED.latitude,
         longitude            = EXCLUDED.longitude,
         google_access_token  = EXCLUDED.google_access_token,
         google_refresh_token = COALESCE(EXCLUDED.google_refresh_token,
                                         google_profiles.google_refresh_token)
       RETURNING *`,
      [
        input.companyId,
        input.googleLocationId,
        input.placeId,
        input.businessName,
        input.address,
        input.city,
        input.latitude,
        input.longitude,
        input.accessTokenEnc,
        input.refreshTokenEnc,
      ],
    );
    return versFiche(r[0]);
  },

  async listProfilesForUser(userId) {
    // La jointure porte le filtre : aucune fiche d'un autre utilisateur ne peut
    // remonter, même si l'appelant oublie de vérifier quoi que ce soit.
    const r = await q(
      `SELECT gp.* FROM google_profiles gp
       JOIN companies c ON c.id = gp.company_id
       WHERE c.user_id = $1
       ORDER BY gp.created_at`,
      [userId],
    );
    return r.map(versFiche);
  },

  async findProfileForUser(userId, profileId) {
    const r = await q(
      `SELECT gp.* FROM google_profiles gp
       JOIN companies c ON c.id = gp.company_id
       WHERE c.user_id = $1 AND gp.id = $2`,
      [userId, profileId],
    );
    return r[0] ? versFiche(r[0]) : null;
  },

  async countProfilesForUser(userId) {
    const r = await q<{ n: string }>(
      `SELECT count(*)::text AS n FROM google_profiles gp
       JOIN companies c ON c.id = gp.company_id
       WHERE c.user_id = $1`,
      [userId],
    );
    return Number(r[0].n);
  },

  async listProfilesWithAutoReplyEnabled() {
    const r = await q("SELECT * FROM google_profiles WHERE ai_auto_reply = true");
    return r.map(versFiche);
  },

  async listReviewsForProfile(profileId, limite = 50) {
    const r = await q(
      `SELECT * FROM reviews WHERE google_profile_id = $1 AND disparu_le IS NULL
        ORDER BY COALESCE(review_date, created_at) DESC LIMIT $2`,
      [profileId, limite],
    );
    return r.map(versAvis);
  },

  async listerAvisDisparus(profileId) {
    const r = await q(
      `SELECT * FROM reviews WHERE google_profile_id = $1 AND disparu_le IS NOT NULL
        ORDER BY disparu_le DESC, review_date DESC NULLS LAST`,
      [profileId],
    );
    return r.map(versAvis);
  },

  async noterDisparitionsAnnoncees(reviewIds) {
    await q("UPDATE reviews SET disparu_annonce_le = now() WHERE id = ANY($1::uuid[])", [reviewIds]);
  },

  async creerAvis(input) {
    const r = await q(
      `INSERT INTO reviews
         (google_profile_id, google_review_id, reviewer_name, rating, comment, ai_reply_draft)
       SELECT $1::uuid, $2 || gen_random_uuid(), $3::varchar, $4::smallint, $5::text, $6::text
        WHERE NOT EXISTS (
          SELECT 1 FROM reviews
           WHERE google_profile_id = $1::uuid AND rating = $4::smallint
             AND reviewer_name IS NOT DISTINCT FROM $3::varchar
             AND comment IS NOT DISTINCT FROM $5::text)
       RETURNING *`,
      [
        input.profileId,
        PREFIXE_AVIS_SAISI,
        input.reviewerName,
        input.rating,
        input.comment,
        input.draft,
      ],
    );
    return r[0] ? versAvis(r[0]) : null;
  },

  async noterDemandeAccord(reviewId) {
    await q("UPDATE reviews SET demande_le = now() WHERE id = $1", [reviewId]);
  },

  async deciderReponse(reviewId, { accord, texte }) {
    // La condition est DANS la requête : deux clics rapprochés, ou un client qui
    // change d'avis pendant que nous copions son texte, ne passent qu'une fois.
    const r = await q(
      accord
        ? `UPDATE reviews SET ai_reply_draft = COALESCE($2::text, ai_reply_draft),
                              accord_le = now(), refus_le = NULL, refusee_google = NULL
            WHERE id = $1 AND accord_le IS NULL AND status <> 'approved'
              AND disparu_le IS NULL RETURNING id`
        : `UPDATE reviews SET refus_le = now()
            WHERE id = $1 AND accord_le IS NULL AND status <> 'approved'
              AND disparu_le IS NULL RETURNING id`,
      accord ? [reviewId, texte ?? null] : [reviewId],
    );
    return r.length > 0;
  },

  async listerAvisSuivis(limite = 200) {
    const r = await q(
      `SELECT * FROM reviews
        WHERE status <> 'approved' AND refus_le IS NULL AND envoyee_le IS NULL
          AND disparu_le IS NULL AND (demande_le IS NOT NULL OR accord_le IS NOT NULL)
        ORDER BY accord_le NULLS LAST, demande_le LIMIT $1`,
      [limite],
    );
    return r.map(versAvis);
  },

  async majGestionnaire(profileId, actif) {
    await q(
      `UPDATE google_profiles
          SET gestionnaire_depuis = CASE WHEN $2::boolean
                THEN COALESCE(gestionnaire_depuis, now()) END
        WHERE id = $1`,
      [profileId, actif],
    );
  },

  async relierFicheGoogle({ profileId, compte, locationId, refreshTokenEnc }) {
    // Un établissement déjà relié reste à celui qui l'a relié : le reprendre
    // donnerait au second ses clients, ses rendez-vous et son historique.
    //
    // Le jeton d'une heure n'est pas gardé : on en redemande un à chaque besoin.
    const r = await q(
      `UPDATE google_profiles
          SET google_location_id = $2, google_compte = $3, google_refresh_token = $4,
              google_access_token = NULL, google_coupe_le = NULL,
              google_connecte_le = COALESCE(google_connecte_le, now()),
              google_lecture_due_le = NULL
        WHERE id = $1
          AND NOT EXISTS (SELECT 1 FROM google_profiles
                           WHERE google_location_id = $2 AND id <> $1)
        RETURNING id`,
      [profileId, locationId, compte, refreshTokenEnc],
    );
    return r.length > 0;
  },

  async delierFicheGoogle(profileId) {
    // L'accès d'abord : c'est lui qui ne doit plus exister si la suite échoue.
    await q(
      `UPDATE google_profiles
          SET google_compte = NULL, google_refresh_token = NULL, google_access_token = NULL,
              google_connecte_le = NULL, google_lecture_due_le = NULL,
              google_avis_lus_le = NULL, google_coupe_le = NULL
        WHERE id = $1`,
      [profileId],
    );
    // L'établissement redevient libre : vendu, son nouveau patron doit pouvoir le relier.
    await q(
      `UPDATE google_profiles g SET google_location_id = $2 || g.company_id
        WHERE g.id = $1 AND NOT EXISTS (SELECT 1 FROM google_profiles
                                         WHERE google_location_id = $2 || g.company_id)`,
      [profileId, idSansAcces("")],
    );
    await q("DELETE FROM reviews WHERE google_profile_id = $1 AND google_review_id LIKE 'accounts/%'", [
      profileId,
    ]);
  },

  async getConnexionGoogle(profileId) {
    const r = await q<{
      google_compte: string | null;
      google_location_id: string;
      google_refresh_token: string | null;
      google_coupe_le: Date | null;
    }>(
      `SELECT google_compte, google_location_id, google_refresh_token, google_coupe_le
         FROM google_profiles WHERE id = $1`,
      [profileId],
    );
    return r[0]
      ? {
          compte: r[0].google_compte,
          locationId: r[0].google_location_id,
          refreshTokenEnc: r[0].google_refresh_token,
          coupeLe: r[0].google_coupe_le,
        }
      : null;
  },

  async noterAccesCoupe(profileId) {
    await q(
      "UPDATE google_profiles SET google_coupe_le = COALESCE(google_coupe_le, now()) WHERE id = $1",
      [profileId],
    );
  },

  async reserverLecturesGoogle(prochaine, limite) {
    const r = await q<{ id: string }>(
      `UPDATE google_profiles SET google_lecture_due_le = $1
        WHERE id IN (
          SELECT id FROM google_profiles
           WHERE google_compte IS NOT NULL AND google_coupe_le IS NULL
             AND (google_lecture_due_le IS NULL OR google_lecture_due_le <= now())
           ORDER BY google_lecture_due_le NULLS FIRST LIMIT $2 FOR UPDATE SKIP LOCKED)
        RETURNING id`,
      [prochaine, limite],
    );
    return r.map((x) => x.id);
  },

  async enregistrerLecture(profileId, { nouveaux, changes, disparus, perimes }, vus) {
    const ligne = (a: ChampsAvis & { id?: string }) => ({
      id: a.id ?? null,
      google_review_id: a.googleReviewId,
      reviewer_name: a.reviewerName,
      rating: a.rating,
      comment: a.comment,
      ai_reply_draft: a.aiReplyDraft,
      reply_text: a.replyText,
      status: a.status,
      review_date: a.avisLe,
      demande_le: a.demandeLe,
      accord_le: a.accordLe,
      refus_le: a.refusLe,
      envoyee_le: a.envoyeeLe,
      refusee_google: a.refuseeGoogleLe,
    });
    // Une requête pour tous, quel que soit le nombre d'avis.
    const lignes = (v: ChampsAvis[]) => JSON.stringify(v.map(ligne));
    if (changes.length > 0) {
      await q(
        `UPDATE reviews r
            SET google_review_id = x.google_review_id, reviewer_name = x.reviewer_name,
                rating = x.rating, comment = x.comment, ai_reply_draft = x.ai_reply_draft,
                reply_text = x.reply_text, status = x.status, review_date = x.review_date,
                demande_le = x.demande_le, accord_le = x.accord_le, refus_le = x.refus_le,
                envoyee_le = x.envoyee_le, refusee_google = x.refusee_google,
                -- Lu, donc de nouveau là. S'il repart, le client est prévenu encore.
                disparu_le = NULL, disparu_annonce_le = NULL
           FROM jsonb_populate_recordset(NULL::reviews, $2::jsonb) x
          WHERE r.id = x.id AND r.google_profile_id = $1`,
        [profileId, lignes(changes)],
      );
    }
    if (nouveaux.length > 0) {
      await q(
        `INSERT INTO reviews
           (google_profile_id, google_review_id, reviewer_name, rating, comment, ai_reply_draft,
            reply_text, status, review_date, demande_le, accord_le, refus_le, envoyee_le, refusee_google)
         SELECT $1::uuid, google_review_id, reviewer_name, rating, comment, ai_reply_draft,
                reply_text, status, review_date, demande_le, accord_le, refus_le, envoyee_le, refusee_google
           FROM jsonb_populate_recordset(NULL::reviews, $2::jsonb)
         ON CONFLICT (google_review_id) DO NOTHING`,
        [profileId, lignes(nouveaux)],
      );
    }
    if (disparus.length > 0) {
      await q(
        "UPDATE reviews SET disparu_le = now() WHERE google_profile_id = $1 AND id = ANY($2::uuid[])",
        [profileId, disparus],
      );
    }
    if (perimes.length > 0) {
      await q("DELETE FROM reviews WHERE google_profile_id = $1 AND id = ANY($2::uuid[])", [
        profileId,
        perimes,
      ]);
    }
    await q(
      "UPDATE reviews SET lu_le = now() WHERE google_profile_id = $1 AND google_review_id = ANY($2::text[])",
      [profileId, vus],
    );
    await q("UPDATE google_profiles SET google_avis_lus_le = now() WHERE id = $1", [profileId]);
  },

  async effacerAvisNonRelus(avant) {
    const r = await q(
      "DELETE FROM reviews WHERE google_review_id LIKE 'accounts/%' AND lu_le < $1 RETURNING id",
      [avant],
    );
    return r.length;
  },

  async listerReponsesAEnvoyer(limite) {
    const r = await q(
      `SELECT r.* FROM reviews r JOIN google_profiles gp ON gp.id = r.google_profile_id
        WHERE r.accord_le IS NOT NULL AND r.envoyee_le IS NULL AND r.status <> 'approved'
          AND r.disparu_le IS NULL AND r.google_review_id LIKE 'accounts/%'
          AND gp.google_compte IS NOT NULL AND gp.google_coupe_le IS NULL
        ORDER BY r.accord_le LIMIT $1`,
      [limite],
    );
    return r.map(versAvis);
  },

  async noterReponseEnvoyee(reviewId, etat) {
    await q(
      etat === "refusee"
        ? `UPDATE reviews SET accord_le = NULL, envoyee_le = NULL, refusee_google = now()
            WHERE id = $1`
        : `UPDATE reviews
              SET envoyee_le = now(), refusee_google = NULL,
                  status     = CASE WHEN $2 THEN 'approved' ELSE status END,
                  reply_text = CASE WHEN $2 THEN ai_reply_draft ELSE reply_text END
            WHERE id = $1`,
      etat === "refusee" ? [reviewId] : [reviewId, etat === "en_ligne"],
    );
  },

  async ouvrirPreparationFiche(companyId) {
    const r = await q(
      `INSERT INTO preparations_fiche (company_id) VALUES ($1)
       ON CONFLICT (company_id) DO NOTHING RETURNING company_id`,
      [companyId],
    );
    return r.length > 0;
  },

  async getPreparationFiche(companyId) {
    const r = await q(`${PREPARATION} WHERE p.company_id = $1`, [companyId]);
    return r[0] ? versPreparation(r[0]) : null;
  },

  async listerPreparationsFiche() {
    return (await q(`${PREPARATION} ORDER BY p.demandee_le`)).map(versPreparation);
  },

  async noterInfosFiche(companyId, infos) {
    const r = await q(
      `UPDATE preparations_fiche SET infos = $2, infos_le = now()
        WHERE company_id = $1 AND prete_le IS NULL RETURNING company_id`,
      [companyId, JSON.stringify(infos)],
    );
    return r.length > 0;
  },

  async marquerFichePrete(companyId) {
    const r = await q(
      `UPDATE preparations_fiche SET prete_le = now()
        WHERE company_id = $1 AND prete_le IS NULL RETURNING company_id`,
      [companyId],
    );
    return r.length > 0;
  },

  async listPendingReviews(profileId) {
    // Un avis saisi à la main n'a pas d'identifiant Google : le traitement
    // automatique ne saurait pas où publier sa réponse.
    const r = await q(
      `SELECT r.* FROM reviews r JOIN google_profiles gp ON gp.id = r.google_profile_id
        WHERE r.google_profile_id = $1 AND r.status = 'pending' AND r.disparu_le IS NULL
          AND r.google_review_id NOT LIKE $2 || '%'
          AND r.demande_le IS NULL AND r.accord_le IS NULL AND r.refus_le IS NULL
          AND (gp.google_connecte_le IS NULL OR r.review_date IS NULL
               OR r.review_date >= gp.google_connecte_le - $3 * interval '1 millisecond')
        ORDER BY r.created_at`,
      [profileId, PREFIXE_AVIS_SAISI, AVIS_RECENTS_MS],
    );
    return r.map(versAvis);
  },

  async getReviewById(reviewId) {
    const r = await q("SELECT * FROM reviews WHERE id = $1", [reviewId]);
    return r[0] ? versAvis(r[0]) : null;
  },

  async getProfileById(profileId) {
    const r = await q("SELECT * FROM google_profiles WHERE id = $1", [profileId]);
    return r[0] ? versFiche(r[0]) : null;
  },

  async getCompanyForProfile(profileId) {
    const r = await q(
      `SELECT c.* FROM companies c
       JOIN google_profiles gp ON gp.company_id = c.id
       WHERE gp.id = $1`,
      [profileId],
    );
    return r[0] ? versEntreprise(r[0]) : null;
  },

  async saveReviewReply(reviewId, replyText) {
    const r = await q(
      `UPDATE reviews SET ai_reply_draft = $2, reply_text = $2, status = 'approved'
       WHERE id = $1 RETURNING id`,
      [reviewId, replyText],
    );
    if (r.length === 0) throw new Error(`Avis introuvable : ${reviewId}`);
  },

  async saveReviewDraft(reviewId, draft) {
    // `reply_text` et `status` ne bougent pas : NOTRE RÉPONSE n'est pas
    // envoyée, et l'avis reste dans la file « à valider ». L'avis du client
    // reste visible sur sa fiche — nous ne masquons jamais un avis.
    const r = await q(
      `UPDATE reviews SET ai_reply_draft = $2, status = 'pending'
       WHERE id = $1 RETURNING id`,
      [reviewId, draft],
    );
    if (r.length === 0) throw new Error(`Avis introuvable : ${reviewId}`);
  },

  async saveMagicLink(record) {
    await q(
      `INSERT INTO magic_links (token_hash, user_id, expires_at, used_at)
       VALUES ($1, $2, to_timestamp($3 / 1000.0), NULL)
       ON CONFLICT (token_hash) DO NOTHING`,
      [record.tokenHash, record.userId, record.expiresAt],
    );
  },

  async consumeMagicLink(tokenHash, now = Date.now()) {
    // UNE SEULE instruction, donc atomique. Les prévisualiseurs de lien (Gmail,
    // WhatsApp, Outlook) ouvrent les URL avant l'utilisateur : un test suivi
    // d'une écriture laisserait passer deux consommations du même jeton.
    //
    // La branche UPDATE renvoie `used_at = NULL` de façon explicite — c'est
    // l'état d'AVANT, celui que l'appelant doit voir pour conclure « valide ».
    const r = await q<{
      token_hash: string;
      user_id: string;
      expires_at: Date;
      used_at: Date | null;
    }>(
      `WITH maj AS (
         UPDATE magic_links SET used_at = to_timestamp($2 / 1000.0)
         WHERE token_hash = $1 AND used_at IS NULL
         RETURNING token_hash, user_id, expires_at
       )
       SELECT token_hash, user_id, expires_at, NULL::timestamptz AS used_at FROM maj
       UNION ALL
       SELECT token_hash, user_id, expires_at, used_at FROM magic_links
       WHERE token_hash = $1 AND NOT EXISTS (SELECT 1 FROM maj)`,
      [tokenHash, now],
    );
    if (!r[0]) return null;
    return {
      tokenHash: r[0].token_hash,
      userId: r[0].user_id,
      expiresAt: r[0].expires_at.getTime(),
      usedAt: r[0].used_at ? r[0].used_at.getTime() : null,
    } satisfies MagicLinkRecord;
  },

  async marquerEvenementStripe(id, type) {
    // ON CONFLICT DO NOTHING fait office de verrou : l'insertion réussit une
    // seule fois, quel que soit le nombre de rejeux simultanés. Un test suivi
    // d'une écriture laisserait passer deux traitements concurrents.
    const r = await q(
      `INSERT INTO stripe_events (id, type) VALUES ($1, $2)
       ON CONFLICT (id) DO NOTHING
       RETURNING id`,
      [id, type],
    );
    return r.length > 0;
  },

  async majAbonnement(input) {
    const champs: string[] = ["subscription_status = $2"];
    const valeurs: unknown[] = [input.userId, input.statut];
    if (input.stripeCustomerId) {
      valeurs.push(input.stripeCustomerId);
      champs.push(`stripe_customer_id = $${valeurs.length}`);
    }
    if (input.stripeSubscriptionId) {
      valeurs.push(input.stripeSubscriptionId);
      champs.push(`stripe_subscription_id = $${valeurs.length}`);
    }
    const palier = PLANS.find((p) => p.id === input.planId);
    if (palier) {
      // Le prix suit la formule : resté à 49, l'écran du client et notre revenu
      // mensuel auraient menti dès la première souscription à Essentiel.
      const periode = input.periode ?? "mois";
      valeurs.push(palier.id, prixParMoisCentimes(palier, periode) / 100, periode);
      const n = valeurs.length;
      champs.push(`plan_id = $${n - 2}`, `plan_amount = $${n - 1}`, `periode_facturation = $${n}`);
    }
    // Tout est effacé au retour à l'état actif : une échéance oubliée couperait
    // au prochain refus, sans aucun délai, un client qui avait régularisé.
    if (input.statut === "active") {
      champs.push(
        "payment_failed_at = NULL",
        "grace_period_ends_at = NULL",
        "canceled_at = NULL",
        "arret_signale_le = NULL",
      );
    }
    // COALESCE : Stripe réessaie plusieurs fois, et chaque refus nous arrive.
    // Seul le premier fixe l'échéance, sinon elle reculerait à chaque tentative.
    if (input.statut === "past_due") {
      valeurs.push(DELAI_IMPAYE_JOURS);
      champs.push(
        "payment_failed_at = COALESCE(payment_failed_at, now())",
        `grace_period_ends_at = COALESCE(grace_period_ends_at, now() + make_interval(days => $${valeurs.length}))`,
      );
    }
    if (input.statut === "canceled") champs.push("canceled_at = now()");

    await q(`UPDATE companies SET ${champs.join(", ")} WHERE user_id = $1`, valeurs);
  },

  async listerArretsASignaler(maintenant = new Date()) {
    const r = await q(
      `SELECT * FROM companies
        WHERE subscription_status = 'past_due' AND arret_signale_le IS NULL
          AND (grace_period_ends_at IS NULL OR grace_period_ends_at <= $1)
        LIMIT 20`,
      [maintenant],
    );
    return r.map(versEntreprise);
  },

  async marquerArretSignale(companyId) {
    const r = await q(
      `UPDATE companies SET arret_signale_le = now()
        WHERE id = $1 AND arret_signale_le IS NULL RETURNING id`,
      [companyId],
    );
    return r.length > 0;
  },

  async estDesabonne(phone) {
    const r = await q("SELECT 1 FROM sms_optouts WHERE phone = $1", [phone]);
    return r.length > 0;
  },

  async tachesFaites(profileId) {
    const r = await q<{ tache: string; faite_le: Date }>(
      "SELECT tache, faite_le FROM programme_taches WHERE google_profile_id = $1",
      [profileId],
    );
    return r.map((x) => ({ tache: x.tache, faiteLe: x.faite_le }));
  },

  async cocherTache(profileId, tache, faite) {
    await q(
      faite
        ? `INSERT INTO programme_taches (google_profile_id, tache) VALUES ($1, $2)
           ON CONFLICT (google_profile_id, tache) DO NOTHING`
        : "DELETE FROM programme_taches WHERE google_profile_id = $1 AND tache = $2",
      [profileId, tache],
    );
  },

  async compterDemandesAvis(profileId, depuis) {
    const r = await q<{ n: string }>(
      `SELECT count(*) AS n FROM review_requests
        WHERE google_profile_id = $1 AND status = 'sent' AND COALESCE(sent_at, created_at) >= $2`,
      [profileId, depuis],
    );
    return Number(r[0].n);
  },

  async dernierEnvoiAvis(profileId, phone) {
    // On ne retient que les envois RÉUSSIS : un échec technique n'a jamais
    // dérangé le client, il ne doit donc pas bloquer une nouvelle tentative
    // pendant trois mois.
    const r = await q<{ envoi: Date | null }>(
      `SELECT max(COALESCE(sent_at, created_at)) AS envoi
         FROM review_requests
        WHERE google_profile_id = $1 AND client_phone = $2 AND status = 'sent'`,
      [profileId, phone],
    );
    return r[0]?.envoi ?? null;
  },

  async enregistrerDemandeAvis(input) {
    await q(
      `INSERT INTO review_requests
         (google_profile_id, client_phone, client_name, status, sent_at, failure_reason)
       VALUES ($1, $2, $3, $4, CASE WHEN $4 = 'sent' THEN now() ELSE NULL END, $5)`,
      [
        input.profileId,
        input.clientPhone,
        input.clientName ?? null,
        input.statut,
        input.motifEchec ?? null,
      ],
    );
  },

  async enregistrerDesabonnement(phone, motif = "stop") {
    // ON CONFLICT DO NOTHING : un second STOP ne doit pas écraser la date du
    // premier, qui est la preuve de la date à laquelle le refus a été exprimé.
    await q(
      `INSERT INTO sms_optouts (phone, reason) VALUES ($1, $2)
       ON CONFLICT (phone) DO NOTHING`,
      [phone, motif],
    );
  },

  async creerFacture(input) {
    // Un webhook rejoué ne doit pas produire un second document. On regarde
    // AVANT d'incrémenter le compteur : sinon un rejeu consommerait un numéro
    // pour rien et creuserait un trou dans la série.
    if (input.stripeSessionId) {
      const deja = await q("SELECT * FROM invoices WHERE stripe_session_id = $1", [
        input.stripeSessionId,
      ]);
      if (deja[0]) return versFacture(deja[0]);
    }

    const annee = new Date().getFullYear();
    /*
     * UNE seule instruction, donc atomique. Le UPSERT sur invoice_counters
     * sérialise sur la clé primaire : deux paiements simultanés obtiennent deux
     * séquences distinctes, jamais la même. Un SELECT max()+1 suivi d'un INSERT
     * permettrait le doublon, et une série avec doublon est un problème
     * comptable, pas un détail d'implémentation.
     */
    const r = await q(
      `WITH compteur AS (
         INSERT INTO invoice_counters (annee, dernier) VALUES ($1, 1)
         ON CONFLICT (annee) DO UPDATE SET dernier = invoice_counters.dernier + 1
         RETURNING dernier
       )
       INSERT INTO invoices
         (numero, user_id, client_nom, client_email, designation,
          montant_centimes, devise, tva_ide, payee_le, stripe_session_id)
       SELECT
         'FA-' || $1::text || '-' || lpad(compteur.dernier::text, 4, '0'),
         $2, $3, $4, $5, $6, $7, $8, now(), $9
       FROM compteur
       RETURNING *`,
      [
        annee,
        input.userId,
        input.clientNom,
        input.clientEmail,
        input.designation,
        input.montantCentimes,
        input.devise,
        input.tvaIde,
        input.stripeSessionId,
      ],
    );
    return versFacture(r[0]);
  },

  async marquerFactureEnvoyee(numero) {
    const r = await q(
      "UPDATE invoices SET envoyee_le = now() WHERE numero = $1 RETURNING numero",
      [numero],
    );
    if (r.length === 0) throw new Error(`Facture introuvable : ${numero}`);
  },

  async statistiquesAdmin() {
    /*
     * UNE seule requête, en agrégats. Douze allers-retours pour douze compteurs
     * rendraient la page lente pour rien, et surtout : aucune ligne de donnée
     * personnelle ne quitte la base. Une console d'administration qui déverse
     * la table `users` devient, le jour d'une intrusion, la fuite elle-même.
     */
    const r = await q<Record<string, string>>(
      `SELECT
         (SELECT count(*) FROM users)                                   AS comptes,
         (SELECT count(*) FROM companies)                               AS entreprises,
         (SELECT count(*) FROM google_profiles)                         AS fiches,
         (SELECT count(*) FROM reviews WHERE disparu_le IS NULL)        AS avis,
         (SELECT count(*) FROM reviews
           WHERE status = 'pending' AND disparu_le IS NULL)             AS avis_attente,
         (SELECT count(*) FROM review_requests WHERE status = 'sent')   AS demandes,
         (SELECT count(*) FROM sms_optouts)                             AS desabos,
         (SELECT COALESCE(sum(envoyes), 0) FROM sms_usage
           WHERE mois = date_trunc('month', current_date)::date)        AS sms_mois,
         (SELECT count(*) FROM invoices)                                AS factures,
         (SELECT COALESCE(sum(montant_centimes), 0) FROM invoices)      AS montant`,
    );
    const l = r[0];

    /*
     * Abonnements et MRR.
     *
     * `plan_amount` porte le tarif AUQUEL LE CLIENT A SOUSCRIT, pas celui du
     * catalogue : une hausse de prix ne doit pas gonfler rétroactivement le
     * revenu récurrent des clients déjà engagés.
     */
    const abo = await q<{
      actifs: string; essais: string; expires: string; mrr: string;
    }>(
      `SELECT
         count(*) FILTER (WHERE subscription_status IN ('active','past_due'))::text AS actifs,
         count(*) FILTER (WHERE subscription_status = 'trialing'
                            AND trial_ends_at IS NOT NULL
                            AND trial_ends_at > now())::text AS essais,
         count(*) FILTER (WHERE subscription_status = 'trialing'
                            AND trial_ends_at IS NOT NULL AND trial_ends_at <= now())::text AS expires,
         COALESCE(sum(plan_amount) FILTER (
           WHERE subscription_status IN ('active','past_due')), 0)::text AS mrr
       FROM companies`,
    );

    /*
     * Séries temporelles.
     *
     * Inscriptions et revenus sont réunis par clé de date plutôt que renvoyés
     * séparément : deux listes à recoller côté écran finiraient par diverger
     * dès qu'un jour existe dans l'une et pas dans l'autre.
     *
     * `generate_series` produit les jours SANS activité : sans lui, un graphique
     * sauterait du 3 au 9 septembre et laisserait croire à une semaine dense.
     */
    const serie = async (pas: "day" | "month", depuis: string) =>
      q<{ cle: string; inscriptions: string; revenu: string }>(
        `WITH bornes AS (
           SELECT generate_series(
             date_trunc($1, now() - $2::interval),
             date_trunc($1, now()),
             ('1 ' || $1)::interval
           ) AS d
         )
         SELECT
           to_char(b.d, CASE WHEN $1 = 'day' THEN 'YYYY-MM-DD' ELSE 'YYYY-MM' END) AS cle,
           (SELECT count(*) FROM users u
             WHERE date_trunc($1, u.created_at) = b.d)::text AS inscriptions,
           (SELECT COALESCE(sum(i.montant_centimes), 0) FROM invoices i
             WHERE date_trunc($1, i.emise_le) = b.d)::text AS revenu
         FROM bornes b
         ORDER BY b.d`,
        [pas, depuis],
      );

    const [pj, pm] = await Promise.all([serie("day", "29 days"), serie("month", "11 months")]);

    const parStatut = await q<{ subscription_status: string; n: string }>(
      "SELECT subscription_status, count(*)::text AS n FROM companies GROUP BY 1",
    );
    const parPalier = await q<{ plan_id: string | null; n: string }>(
      "SELECT plan_id, count(*)::text AS n FROM companies GROUP BY 1",
    );

    /*
     * QUI, et non plus seulement COMBIEN.
     *
     * Une seule requête pour les trois listes, découpée ensuite : trois
     * requêtes finiraient par diverger le jour où l'une des définitions bouge
     * (« en essai » et « en attente de fiche » se distinguent d'un seul champ).
     *
     * Aucune donnée de contact n'est sélectionnée — ni e-mail, ni téléphone,
     * ni nom de personne. Le nom d'entreprise est déjà public sur Google Maps ;
     * l'adresse du client, elle, ne doit pas transiter par une page web.
     *
     * `LIMIT` : la console tient sur un écran. Passé ce seuil, la question
     * n'est plus « qui » mais « combien », et les compteurs y répondent.
     */
    const lignes = await q<{
      company_name: string;
      plan_id: string | null;
      jours: number | null;
      statut: string;
      a_fiche: boolean;
    }>(
      `SELECT c.company_name,
              c.plan_id,
              CASE WHEN c.trial_ends_at IS NULL THEN NULL
                   ELSE ceil(extract(epoch FROM c.trial_ends_at - now()) / 86400)::int
              END AS jours,
              c.subscription_status AS statut,
              EXISTS (SELECT 1 FROM google_profiles g WHERE g.company_id = c.id) AS a_fiche
         FROM companies c
        ORDER BY c.trial_ends_at NULLS LAST, c.created_at
        LIMIT 200`,
    );

    const enLigne = (x: (typeof lignes)[number]) => ({
      entreprise: x.company_name,
      palier: x.plan_id,
      joursRestants: x.jours,
    });

    const abonnes = lignes
      .filter((x) => x.statut === "active" || x.statut === "past_due")
      .map(enLigne);
    // Déjà trié par échéance croissante : celui qui expire en premier est
    // celui qu'il faut appeler en premier.
    const essais = lignes
      .filter((x) => x.statut === "trialing" && x.jours !== null && x.jours > 0)
      .map(enLigne);
    // Ni payant, ni en essai démarré : la fiche n'est pas branchée.
    const attenteFiche = lignes
      .filter(
        (x) =>
          !x.a_fiche &&
          x.jours === null &&
          x.statut !== "active" &&
          x.statut !== "past_due" &&
          x.statut !== "canceled",
      )
      .map(enLigne);

    /*
     * SMS du mois, par entreprise.
     *
     * `smsCeMois` dit combien ; cette liste dit d'où ça vient. Un total qui
     * double sans qu'on sache quel compte l'a fait doubler ne permet aucune
     * décision — et c'est le seul coût variable non borné du produit.
     *
     * Tri décroissant : le plus gros consommateur est celui qui décide de la
     * facture Twilio, et souvent celui à qui proposer le palier au-dessus.
     *
     * Jointure sur `companies` plutôt que sur `users` : aucune coordonnée ne
     * doit remonter jusqu'à la page.
     */
    const sms = await q<{ company_name: string; plan_id: string | null; envoyes: string }>(
      `SELECT c.company_name, c.plan_id, s.envoyes::text
         FROM sms_usage s
         JOIN companies c ON c.id = s.company_id
        WHERE s.mois = date_trunc('month', current_date)::date
          AND s.envoyes > 0
        ORDER BY s.envoyes DESC
        LIMIT 50`,
    );
    const smsParEntreprise = sms.map((x) => ({
      entreprise: x.company_name,
      palier: x.plan_id,
      envoyes: Number(x.envoyes),
    }));

    const abonnements: Record<string, number> = {};
    for (const x of parStatut) abonnements[x.subscription_status] = Number(x.n);
    const paliers: Record<string, number> = {};
    for (const x of parPalier) paliers[x.plan_id ?? "sans palier"] = Number(x.n);

    return {
      comptes: Number(l.comptes),
      entreprises: Number(l.entreprises),
      fiches: Number(l.fiches),
      abonnements,
      paliers,
      avis: Number(l.avis),
      avisEnAttente: Number(l.avis_attente),
      demandesAvis: Number(l.demandes),
      desabonnements: Number(l.desabos),
      smsCeMois: Number(l.sms_mois),
      facturesEmises: Number(l.factures),
      montantFactureCentimes: Number(l.montant),

      abonnes,
      essais,
      attenteFiche,
      smsParEntreprise,

      abonnesActifs: Number(abo[0].actifs),
      essaisEnCours: Number(abo[0].essais),
      essaisExpires: Number(abo[0].expires),
      // `plan_amount` est en francs par mois, avec des centimes à l'année ; le
      // MRR s'exprime en centimes comme tous les montants du produit.
      mrrCentimes: Math.round(Number(abo[0].mrr) * 100),
      // Pour mille et non pourcentage : avec trois comptes, un pourcentage
      // entier afficherait 33 % ou 0 %, jamais rien entre les deux.
      tauxConversionPourMille:
        Number(l.comptes) > 0
          ? Math.round((Number(abo[0].actifs) / Number(l.comptes)) * 1000)
          : 0,

      parJour: pj.map((x) => ({
        cle: x.cle,
        inscriptions: Number(x.inscriptions),
        revenuCentimes: Number(x.revenu),
      })),
      parMois: pm.map((x) => ({
        cle: x.cle,
        inscriptions: Number(x.inscriptions),
        revenuCentimes: Number(x.revenu),
      })),
    } satisfies StatistiquesAdmin;
  },

  async listerClients(profileId, limite = 100) {
    /*
     * UNE requête, deux sources réunies. Il n'existe pas de table « clients »,
     * et c'est délibéré : tenir un fichier clients créerait une base de données
     * personnelles à protéger, déclarer et purger, pour une valeur que les
     * rendez-vous et les demandes d'avis donnent déjà.
     *
     * Le numéro sert de clé — seule donnée toujours présente. Le nom vient de
     * la source qui l'a recueilli, `max()` retenant simplement une valeur non
     * nulle quand les deux en ont une.
     */
    const r = await q<{
      phone: string;
      name: string | null;
      dernier_avis: Date | null;
      dernier_rdv: Date | null;
      prevu: Date | null;
      non_envoye: string | null;
      desabonne: boolean;
    }>(
      `WITH contacts AS (
         SELECT client_phone AS phone, client_name AS name,
                NULL::timestamptz AS avis, requested_at AS rdv,
                NULL::timestamptz AS prevu, NULL::text AS motif
           FROM appointments WHERE google_profile_id = $1
         UNION ALL
         SELECT client_phone, client_name,
                CASE WHEN status = 'sent' THEN COALESCE(sent_at, created_at) END,
                NULL::timestamptz,
                CASE WHEN status = 'pending' THEN due_at END,
                CASE WHEN status IN ('failed', 'skipped') THEN failure_reason END
           FROM review_requests
          WHERE google_profile_id = $1
            -- Les échecs d'envois manuels étaient déjà montrés au moment du
            -- clic : seuls ceux partis sans l'artisan ont besoin d'être dits.
            AND (status IN ('sent', 'pending') OR due_at IS NOT NULL)
       )
       SELECT c.phone,
              max(c.name)                       AS name,
              max(c.avis)                       AS dernier_avis,
              max(c.rdv)                        AS dernier_rdv,
              max(c.prevu)                      AS prevu,
              CASE WHEN max(c.prevu) IS NULL AND max(c.avis) IS NULL
                   THEN max(c.motif) END        AS non_envoye,
              (o.phone IS NOT NULL)             AS desabonne
         FROM contacts c
         LEFT JOIN sms_optouts o ON o.phone = c.phone
        GROUP BY c.phone, o.phone
        ORDER BY COALESCE(max(c.prevu), max(c.rdv), max(c.avis)) DESC NULLS LAST
        LIMIT $2`,
      [profileId, limite],
    );

    return r.map(
      (x): ClientRecord => ({
        phone: x.phone,
        name: x.name ?? null,
        dernierAvisDemande: x.dernier_avis ?? null,
        dernierRendezVous: x.dernier_rdv ?? null,
        avisPrevuLe: x.prevu ?? null,
        avisNonEnvoye: x.non_envoye ?? null,
        desabonne: Boolean(x.desabonne),
      }),
    );
  },

  async demarrerEssaiSiPremiereFiche(companyId, fin) {
    /*
     * UNE seule instruction, donc atomique et idempotente.
     *
     * `trial_started_at IS NULL` est la garde : sans elle, chaque reconnexion
     * de fiche repousserait la fin de l'essai, et un artisan pourrait le
     * prolonger indéfiniment en débranchant puis rebranchant sa fiche.
     *
     * La condition sur le statut évite de réveiller un essai chez un client
     * devenu payant ou résilié.
     */
    const r = await q<{ trial_ends_at: Date }>(
      `UPDATE companies
          SET trial_started_at = now(), trial_ends_at = $2
        WHERE id = $1
          AND subscription_status = 'trialing'
          AND trial_started_at IS NULL
        RETURNING trial_ends_at`,
      [companyId, fin],
    );
    return r[0]?.trial_ends_at ?? null;
  },

  // --- Suivi de position (Geo-Grid) -----------------------------------------

  async listerMotsClesARelever(avant: Date, limite = 20) {
    /*
     * Les jointures ne sont pas des filtres de confort : sans `place_id`, on ne
     * saurait pas reconnaitre l'artisan parmi les resultats de Google ; sans
     * coordonnees, la grille n'a pas de centre. Une fiche incomplete serait
     * relevee pour rien a chaque passage.
     *
     * `country` vient de l'entreprise et non de la fiche : c'est lui qui oriente
     * les resultats Google, et il est toujours renseigne.
     */
    const r = await q<{
      id: string; google_profile_id: string; keyword: string;
      place_id: string; latitude: string; longitude: string; country: string;
    }>(
      `SELECT k.id, k.google_profile_id, k.keyword,
              g.place_id, g.latitude, g.longitude, c.country
         FROM tracked_keywords k
         JOIN google_profiles g ON g.id = k.google_profile_id
         JOIN companies c       ON c.id = g.company_id
        WHERE g.place_id IS NOT NULL
          AND g.latitude IS NOT NULL
          AND g.longitude IS NOT NULL
          AND (k.last_scanned_at IS NULL OR k.last_scanned_at < $1)
          -- Un relevé se paie : un compte dont l'accès est fermé n'en déclenche
          -- plus. Même règle que accesAutorise() ; elle est ici parce qu'un
          -- filtre appliqué APRÈS le LIMIT laisserait trois comptes expirés
          -- bloquer la file de tous les autres.
          AND (c.subscription_status = 'active'
               OR (c.subscription_status = 'trialing' AND c.trial_ends_at > now())
               OR (c.subscription_status = 'past_due' AND c.grace_period_ends_at > now()))
        ORDER BY k.last_scanned_at NULLS FIRST
        LIMIT $2`,
      [avant, limite],
    );
    return r.map((x) => ({
      id: x.id,
      googleProfileId: x.google_profile_id,
      motCle: x.keyword,
      placeId: x.place_id,
      latitude: Number(x.latitude),
      longitude: Number(x.longitude),
      pays: x.country,
    }));
  },

  async creerMotCleSuivi(googleProfileId: string, motCle: string) {
    // ON CONFLICT et non un SELECT prealable : deux rattachements simultanes
    // de la meme fiche passeraient tous deux le test d'existence.
    await q(
      `INSERT INTO tracked_keywords (google_profile_id, keyword)
       VALUES ($1, $2)
       ON CONFLICT (google_profile_id, keyword) DO NOTHING`,
      [googleProfileId, motCle],
    );
  },

  async enregistrerReleve(input) {
    /*
     * UNE transaction pour les deux ecritures. Un releve enregistre sans
     * horodatage serait refait au passage suivant — le meme cout, la meme
     * ligne, indefiniment. Un horodatage sans releve ferait croire a un suivi
     * qui n'a rien produit.
     */
    await enTransaction(async (executer) => {
      await executer(
        `INSERT INTO rank_trackings (google_profile_id, keyword, grid_points)
         VALUES ($1, $2, $3)`,
        [input.googleProfileId, input.motCle, JSON.stringify(input.points)],
      );
      await executer(
        `UPDATE tracked_keywords SET last_scanned_at = now()
          WHERE google_profile_id = $1 AND keyword = $2`,
        [input.googleProfileId, input.motCle],
      );
    });
  },

  async listerMotsClesSuivis(googleProfileId) {
    const r = await q<{ keyword: string; last_scanned_at: Date | null }>(
      `SELECT keyword, last_scanned_at FROM tracked_keywords
        WHERE google_profile_id = $1 ORDER BY created_at, keyword`,
      [googleProfileId],
    );
    return r.map((x) => ({ motCle: x.keyword, dernierReleve: x.last_scanned_at ?? null }));
  },

  async retirerMotCleSuivi(googleProfileId, motCle) {
    await q("DELETE FROM tracked_keywords WHERE google_profile_id = $1 AND keyword = $2", [
      googleProfileId,
      motCle,
    ]);
  },

  async listerReleves(googleProfileId, depuis) {
    const r = await q<{ keyword: string; grid_points: unknown; tracked_at: Date }>(
      `SELECT keyword, grid_points, tracked_at FROM rank_trackings
        WHERE google_profile_id = $1 AND tracked_at >= $2
        ORDER BY tracked_at DESC`,
      [googleProfileId, depuis],
    );
    return r.map((x) => ({ motCle: x.keyword, points: x.grid_points, le: x.tracked_at }));
  },

  // --- Visibilité IA --------------------------------------------------------

  async prendreFichesVisibiliteIa({ planIds, maintenant, relance, limite }) {
    // SKIP LOCKED : deux planificateurs lancés par erreur poseraient deux fois
    // les mêmes questions, donc les paieraient deux fois.
    const r = await q<{
      id: string; business_name: string; city: string; trade_type: string; country: string;
    }>(
      `UPDATE google_profiles g SET visibilite_ia_due_le = $3
         FROM companies c
        WHERE c.id = g.company_id
          AND g.id IN (
            SELECT p.id FROM google_profiles p
              JOIN companies e ON e.id = p.company_id
             WHERE e.plan_id = ANY($1)
               AND btrim(coalesce(p.city, '')) <> ''
               AND (p.visibilite_ia_due_le IS NULL OR p.visibilite_ia_due_le <= $2)
               -- Même règle que accesAutorise(), voir listerMotsClesARelever.
               AND (e.subscription_status = 'active'
                    OR (e.subscription_status = 'trialing' AND e.trial_ends_at > $2)
                    OR (e.subscription_status = 'past_due' AND e.grace_period_ends_at > $2))
             ORDER BY p.visibilite_ia_due_le NULLS FIRST
             LIMIT $4
             FOR UPDATE OF p SKIP LOCKED
          )
        RETURNING g.id, g.business_name, g.city, c.trade_type, c.country`,
      [planIds, maintenant, relance, limite],
    );
    return r.map((x) => ({
      googleProfileId: x.id,
      nom: x.business_name,
      ville: x.city,
      tradeType: x.trade_type,
      pays: x.country,
    }));
  },

  async enregistrerVisibiliteIa({ googleProfileId, reponses, le, prochaine }) {
    // Les réponses et la prochaine échéance ensemble : même raison que
    // enregistrerReleve.
    await enTransaction(async (executer) => {
      for (const r of reponses) {
        await executer(
          `INSERT INTO visibilite_ia (google_profile_id, question, citee, demandee_le)
           VALUES ($1, $2, $3, $4)`,
          [googleProfileId, r.question, r.citee, le],
        );
      }
      await executer("UPDATE google_profiles SET visibilite_ia_due_le = $2 WHERE id = $1", [
        googleProfileId,
        prochaine,
      ]);
    });
  },

  async listerVisibiliteIa(googleProfileId, depuis) {
    const r = await q<{ question: string; citee: boolean; demandee_le: Date }>(
      `SELECT question, citee, demandee_le FROM visibilite_ia
        WHERE google_profile_id = $1 AND demandee_le >= $2
        ORDER BY demandee_le DESC, question`,
      [googleProfileId, depuis],
    );
    return r.map((x) => ({ question: x.question, citee: x.citee, le: x.demandee_le }));
  },

  // --- Demandes d'avis automatiques -----------------------------------------

  async programmerDemandeAvis(input) {
    const r = await q(
      `INSERT INTO review_requests
         (google_profile_id, client_phone, client_name, status, due_at)
       VALUES ($1, $2, $3, 'pending', $4)
       ON CONFLICT (google_profile_id, client_phone) WHERE status = 'pending' DO NOTHING
       RETURNING id`,
      [input.profileId, input.clientPhone, input.clientName, input.prevueLe],
    );
    return r.length > 0;
  },

  async prendreDemandesAvisDues(maintenant, limite = 20) {
    // SKIP LOCKED : deux planificateurs lancés par erreur se partageraient la
    // file au lieu d'envoyer deux fois.
    const r = await q<{
      id: string; google_profile_id: string; client_phone: string; client_name: string | null;
    }>(
      `UPDATE review_requests SET status = 'failed', failure_reason = 'envoi interrompu'
        WHERE id IN (
          SELECT id FROM review_requests
           WHERE status = 'pending' AND due_at <= $1
           ORDER BY due_at LIMIT $2
           FOR UPDATE SKIP LOCKED
        )
        RETURNING id, google_profile_id, client_phone, client_name`,
      [maintenant, limite],
    );
    return r.map((x) => ({
      id: x.id,
      googleProfileId: x.google_profile_id,
      clientPhone: x.client_phone,
      clientName: x.client_name ?? null,
    }));
  },

  async conclureDemandeAvis(id, statut, motif = null) {
    await q(
      `UPDATE review_requests
          SET status = $2::varchar, failure_reason = $3,
              sent_at = CASE WHEN $2::varchar = 'sent' THEN now() ELSE NULL END
        WHERE id = $1`,
      [id, statut, motif],
    );
  },

  async majAvisAutomatique(profileId, actif) {
    await q("UPDATE google_profiles SET auto_review_request = $2 WHERE id = $1", [
      profileId,
      actif,
    ]);
  },

  async listerEssaisARappeler(maintenant = new Date()) {
    const r = await q<{ id: string; company_name: string; phone_number: string }>(
      `SELECT c.id, c.company_name, u.phone_number
         FROM companies c
         JOIN users u ON u.id = c.user_id
        WHERE c.subscription_status = 'trialing'
          AND c.trial_ends_at IS NOT NULL
          AND c.trial_reminder_sent_at IS NULL
          AND c.trial_ends_at >  $1
          AND c.trial_ends_at <= $1 + interval '24 hours'
          -- Sans mobile, pas de rappel : on écarte plutôt que d'échouer sur
          -- un compte qui ne bloque personne d'autre.
          AND u.phone_number IS NOT NULL AND u.phone_number <> ''`,
      [maintenant],
    );
    return r.map(
      (x): EssaiARappeler => ({
        companyId: x.id,
        companyName: x.company_name,
        phoneNumber: x.phone_number,
      }),
    );
  },

  async marquerRappelEssai(companyId) {
    await q("UPDATE companies SET trial_reminder_sent_at = now() WHERE id = $1", [companyId]);
  },

  async listerFichesPourVideo() {
    // Le filtre d'éligibilité (essai, grâce, abonnement) n'est PAS fait ici :
    // il est déjà tenu par accesAutorise(), une seule règle pour tout le
    // produit. Cette requête rassemble seulement ce qu'il faut pour décider.
    return q(
      `SELECT gp.id                    AS "googleProfileId",
              gp.company_id            AS "companyId",
              gp.business_name         AS "businessName",
              COALESCE(gp.city, '')    AS city,
              c.trade_type             AS "tradeType",
              c.plan_id                AS "planId",
              c.subscription_status    AS "subscriptionStatus",
              c.trial_ends_at          AS "trialEndsAt",
              c.grace_period_ends_at   AS "gracePeriodEndsAt"
         FROM google_profiles gp
         JOIN companies c ON c.id = gp.company_id`,
    );
  },

  async reserverPostVideo(googleProfileId, clePeriode) {
    /*
     * ON CONFLICT DO NOTHING sur (google_profile_id, period_key) : c'est
     * l'insertion elle-même qui fait office de verrou. Deux planificateurs
     * concurrents peuvent tenter la même période — un seul obtient un id, le
     * second reçoit zéro ligne et s'arrête là.
     *
     * Un SELECT préalable laisserait une fenêtre entre la lecture et
     * l'écriture, et cette fenêtre coûte 2,25 $.
     */
    const r = await q<{ id: string }>(
      `INSERT INTO video_posts (google_profile_id, period_key)
       VALUES ($1, $2)
       ON CONFLICT (google_profile_id, period_key) DO NOTHING
       RETURNING id`,
      [googleProfileId, clePeriode],
    );
    return r[0]?.id ?? null;
  },

  async marquerVideoGeneree(id, input) {
    await q(
      `UPDATE video_posts
          SET status = 'generated', personnage = $2, script = $3,
              video_url = $4, cost_usd = $5, generated_at = now()
        WHERE id = $1`,
      [id, input.personnage, input.script, input.videoUrl, input.coutUsd],
    );
  },

  async marquerVideoEchouee(id, motif) {
    await q(
      `UPDATE video_posts SET status = 'failed', failure_reason = $2 WHERE id = $1`,
      // Tronqué : le corps d'erreur de fal.ai peut être volumineux, et la
      // colonne sert à comprendre, pas à archiver.
      [id, motif.slice(0, 1000)],
    );
  },

  async coutVideoDuMois() {
    const r = await q<{ total: string | null }>(
      `SELECT COALESCE(SUM(cost_usd), 0)::text AS total
         FROM video_posts
        WHERE generated_at >= date_trunc('month', now())`,
    );
    return Number(r[0]?.total ?? 0);
  },

  async libererPostVideo(id) {
    // DELETE et non UPDATE : c'est la LIGNE qui verrouille la période, via la
    // contrainte d'unicité. La marquer d'un statut quelconque la laisserait
    // occuper la place.
    await q(`DELETE FROM video_posts WHERE id = $1`, [id]);
  },

  async compterSmsDuMois(companyId) {
    const r = await q<{ envoyes: string }>(
      `SELECT envoyes::text AS envoyes FROM sms_usage
        WHERE company_id = $1 AND mois = date_trunc('month', current_date)::date`,
      [companyId],
    );
    return r[0] ? Number(r[0].envoyes) : 0;
  },

  async incrementerSmsDuMois(companyId) {
    // UPSERT : le premier envoi du mois crée la ligne, les suivants
    // l'incrémentent. Un SELECT suivi d'un INSERT échouerait sur la clé
    // primaire dès deux envois simultanés — cas courant, le worker
    // hebdomadaire traitant plusieurs fiches d'une même agence en parallèle.
    await q(
      `INSERT INTO sms_usage (company_id, mois, envoyes)
       VALUES ($1, date_trunc('month', current_date)::date, 1)
       ON CONFLICT (company_id, mois)
       DO UPDATE SET envoyes = sms_usage.envoyes + 1`,
      [companyId],
    );
  },

  async listerPosts(profileId, limite = 20) {
    const r = await q(
      `SELECT * FROM posts WHERE google_profile_id = $1
        ORDER BY created_at DESC LIMIT $2`,
      [profileId, limite],
    );
    return r.map(versPost);
  },

  async creerPost(input) {
    const r = await q(
      `INSERT INTO posts (google_profile_id, content, topic_tag, scheduled_at, status)
       VALUES ($1, $2, $3, $4, 'draft')
       RETURNING *`,
      [input.profileId, input.content, input.topicTag, input.scheduledAt],
    );
    return versPost(r[0]);
  },

  async majPost(input) {
    // Le filtre sur google_profile_id est DANS la requête : un identifiant
    // deviné ne doit pas laisser réécrire la publication d'un autre artisan.
    const r = await q(
      `UPDATE posts SET content = $3
        WHERE id = $1 AND google_profile_id = $2
        RETURNING id`,
      [input.postId, input.profileId, input.content],
    );
    if (r.length === 0) throw new Error(`Publication introuvable : ${input.postId}`);
  },

  async findAssistantSettings(widgetKey) {
    const r = await q("SELECT * FROM assistant_settings WHERE widget_key = $1", [widgetKey]);
    return r[0] ? versReglagesAssistant(r[0]) : null;
  },

  async creerReglagesAssistant(profileId) {
    /*
     * DO NOTHING et non DO UPDATE : une reconnexion OAuth ne doit pas regénérer
     * la clé. Elle est collée dans le HTML du site de l'artisan — la changer
     * casserait son widget sans qu'il comprenne pourquoi.
     *
     * L'assistant naît désactivé, sans origine autorisée : tant que l'artisan
     * n'a pas déclaré son domaine, aucune requête ne peut consommer son budget.
     */
    await q(
      `INSERT INTO assistant_settings (google_profile_id, widget_key, allowed_origins, is_active)
       VALUES ($1, $2, '', false)
       ON CONFLICT (google_profile_id) DO NOTHING`,
      [profileId, genererWidgetKey()],
    );
    const r = await q("SELECT * FROM assistant_settings WHERE google_profile_id = $1", [
      profileId,
    ]);
    return versReglagesAssistant(r[0]);
  },

  async findAssistantSettingsForUser(userId, profileId) {
    // Le filtre de propriété est DANS la requête : la clé de widget ne doit
    // jamais pouvoir être lue par un autre utilisateur.
    const r = await q(
      `SELECT a.* FROM assistant_settings a
         JOIN google_profiles gp ON gp.id = a.google_profile_id
         JOIN companies c ON c.id = gp.company_id
        WHERE c.user_id = $1 AND a.google_profile_id = $2`,
      [userId, profileId],
    );
    return r[0] ? versReglagesAssistant(r[0]) : null;
  },

  async majReglagesAssistant(input) {
    const champs: string[] = [];
    const valeurs: unknown[] = [input.profileId];
    if (input.allowedOrigins !== undefined) {
      valeurs.push(input.allowedOrigins.join(","));
      champs.push(`allowed_origins = $${valeurs.length}`);
    }
    if (input.faqContext !== undefined) {
      valeurs.push(input.faqContext);
      champs.push(`faq_context = $${valeurs.length}`);
    }
    if (input.isActive !== undefined) {
      valeurs.push(input.isActive);
      champs.push(`is_active = $${valeurs.length}`);
    }
    if (champs.length === 0) return;
    const r = await q(
      `UPDATE assistant_settings SET ${champs.join(", ")}
        WHERE google_profile_id = $1 RETURNING google_profile_id`,
      valeurs,
    );
    if (r.length === 0) throw new Error(`Réglages introuvables : ${input.profileId}`);
  },

  async majSiteAssistant(input) {
    const r = await q(
      `UPDATE assistant_settings
          SET site_url = $2, site_texte = $3, site_pages = $4, site_lu_le = now()
        WHERE google_profile_id = $1 RETURNING google_profile_id`,
      [input.profileId, input.url.slice(0, 300), input.texte, input.pages],
    );
    if (r.length === 0) throw new Error(`Réglages introuvables : ${input.profileId}`);
  },

  async listerFaqAssistant(profileId) {
    return q<FaqAssistantRecord>(
      `SELECT id, question, reponse, fois FROM assistant_faq
        WHERE google_profile_id = $1
        ORDER BY (reponse IS NOT NULL),
                 CASE WHEN reponse IS NULL THEN fois END DESC NULLS LAST, created_at`,
      [profileId],
    );
  },

  async enregistrerFaqAssistant({ profileId, id, question, reponse }) {
    if (id) {
      // Le filtre par fiche est DANS la requête : un identifiant deviné ne doit
      // pas permettre d'écrire dans la mémoire d'une autre entreprise.
      const r = await q(
        `UPDATE assistant_faq SET question = $3, reponse = $4, updated_at = now()
          WHERE id = $2 AND google_profile_id = $1 RETURNING id`,
        [profileId, id, question, reponse],
      );
      if (r.length === 0) throw new Error(`Question introuvable : ${id}`);
      return;
    }
    await q(
      `INSERT INTO assistant_faq (google_profile_id, question, reponse)
       VALUES ($1, $2, $3)
       ON CONFLICT (google_profile_id, lower(question))
       DO UPDATE SET reponse = EXCLUDED.reponse, updated_at = now()`,
      [profileId, question, reponse],
    );
  },

  async supprimerFaqAssistant(profileId, id) {
    await q(`DELETE FROM assistant_faq WHERE id = $2 AND google_profile_id = $1`, [profileId, id]);
  },

  async noterQuestionOuverte(profileId, question, max) {
    await q(
      `INSERT INTO assistant_faq (google_profile_id, question)
       SELECT $1::uuid, $2::varchar
        WHERE EXISTS (SELECT 1 FROM assistant_faq
                       WHERE google_profile_id = $1::uuid AND lower(question) = lower($2))
           OR (SELECT count(*) FROM assistant_faq
                WHERE google_profile_id = $1::uuid AND reponse IS NULL) < $3::int
       ON CONFLICT (google_profile_id, lower(question))
       DO UPDATE SET fois = assistant_faq.fois + 1
        WHERE assistant_faq.reponse IS NULL`,
      [profileId, question, max],
    );
  },

  async compterMessagesAssistant(profileId) {
    const r = await q<{ messages: string }>(
      `SELECT messages::text AS messages FROM assistant_usage
        WHERE google_profile_id = $1 AND jour = current_date`,
      [profileId],
    );
    return r[0] ? Number(r[0].messages) : 0;
  },

  async incrementerMessagesAssistant(profileId) {
    // UPSERT : la première requête du jour crée la ligne, les suivantes
    // l'incrémentent. Un SELECT suivi d'un INSERT échouerait sur la clé
    // primaire dès deux visiteurs simultanés.
    await q(
      `INSERT INTO assistant_usage (google_profile_id, jour, messages)
       VALUES ($1, current_date, 1)
       ON CONFLICT (google_profile_id, jour)
       DO UPDATE SET messages = assistant_usage.messages + 1`,
      [profileId],
    );
  },

  async listerRendezVous(profileId, limite = 50) {
    const r = await q(
      `SELECT * FROM appointments WHERE google_profile_id = $1
        ORDER BY requested_at ASC LIMIT $2`,
      [profileId, limite],
    );
    return r.map(versRendezVous);
  },

  async majStatutRendezVous(input) {
    // Le filtre sur google_profile_id est DANS la requête : un identifiant
    // deviné ne doit pas laisser modifier le rendez-vous d'un autre artisan.
    const r = await q(
      `UPDATE appointments SET status = $3
        WHERE id = $1 AND google_profile_id = $2 RETURNING id`,
      [input.rendezVousId, input.profileId, input.statut],
    );
    if (r.length === 0) throw new Error(`Rendez-vous introuvable : ${input.rendezVousId}`);
  },

  async creerRendezVous(input) {
    const r = await q(
      `INSERT INTO appointments
         (google_profile_id, client_name, client_phone, client_email, requested_at, details)
       SELECT $1::uuid, $2::varchar, $3::varchar, $4::varchar, $5::timestamptz, $6::text
        WHERE NOT EXISTS (
          SELECT 1 FROM appointments
           WHERE google_profile_id = $1::uuid AND client_phone = $3::varchar
             AND requested_at = $5::timestamptz AND status = 'confirmed')
       RETURNING id`,
      [
        input.profileId,
        input.clientName,
        input.clientPhone,
        input.clientEmail ?? null,
        input.requestedAt,
        input.details ?? null,
      ],
    );
    return r.length > 0;
  },

  async listWeeklyStats() {
    // Une seule requête plutôt qu'une boucle avec N requêtes : la tournée
    // hebdomadaire parcourt tout le parc, et le coût d'un aller-retour par
    // fiche deviendrait la partie la plus lente du worker.
    //
    // La jointure sur agency_settings porte la marque blanche : si le
    // propriétaire est une agence, c'est SA marque qui part dans le SMS.
    const r = await q<Record<string, unknown>>(
      `SELECT
         gp.id                        AS google_profile_id,
         gp.business_name,
         u.phone_number,
         rt.grid_points,
         prec.grid_points             AS grid_points_precedent,
         COALESCE(rt.calls_generated, 0)      AS calls_generated,
         COALESCE(rt.directions_generated, 0) AS directions_generated,
         (SELECT count(*) FROM reviews r
           WHERE r.google_profile_id = gp.id AND r.status = 'pending'
             AND r.ai_reply_draft IS NOT NULL AND r.accord_le IS NULL AND r.refus_le IS NULL
             AND r.disparu_le IS NULL
         ) AS pending_reviews,
         a.brand_name
       FROM google_profiles gp
       JOIN companies c ON c.id = gp.company_id
       JOIN users u     ON u.id = c.user_id
       LEFT JOIN agency_settings a ON a.user_id = c.user_id
       -- Le mot-clé PRINCIPAL : le premier suivi. Prendre « le dernier relevé »
       -- tous mots-clés confondus ferait annoncer une position différente chaque
       -- semaine à qui en suit cinq.
       LEFT JOIN LATERAL (
         SELECT k.keyword FROM tracked_keywords k
         WHERE k.google_profile_id = gp.id ORDER BY k.created_at, k.keyword LIMIT 1
       ) kp ON true
       -- JOIN et non LEFT JOIN : sans aucun relevé, le SMS dirait « fiche
       -- introuvable » à un artisan dont la position n'a pas encore été mesurée.
       JOIN LATERAL (
         SELECT * FROM rank_trackings t
         WHERE t.google_profile_id = gp.id
           AND (kp.keyword IS NULL OR t.keyword = kp.keyword)
         ORDER BY t.tracked_at DESC LIMIT 1
       ) rt ON true
       LEFT JOIN LATERAL (
         SELECT t.grid_points FROM rank_trackings t
         WHERE t.google_profile_id = gp.id AND t.keyword = rt.keyword
           AND t.tracked_at < rt.tracked_at
         ORDER BY t.tracked_at DESC LIMIT 1
       ) prec ON true
       -- Sans numéro, pas de rapport : on écarte plutôt que d'échouer, un
       -- artisan sans mobile ne devant pas bloquer la tournée des autres.
       WHERE u.phone_number IS NOT NULL AND u.phone_number <> ''`,
    );

    return r.map((row) => {
      // grid_points est un JSONB : la meilleure position est la plus petite
      // valeur non nulle relevée sur la grille.
      const meilleure = (brut: unknown): number | null => {
        const points = (brut ?? []) as Array<{ position: number | null }>;
        const positions = Array.isArray(points)
          ? points.map((p) => p?.position).filter((p): p is number => typeof p === "number")
          : [];
        return positions.length ? Math.min(...positions) : null;
      };
      const appels = Number(row.calls_generated);
      const itineraires = Number(row.directions_generated);
      // Ces deux colonnes ne sont remplies par rien tant que Google n'ouvre pas
      // son API de statistiques. Zéro veut donc dire « pas mesuré », et l'écrire
      // dans un SMS serait une fausse information.
      const mesure = appels > 0 || itineraires > 0;
      return {
        googleProfileId: row.google_profile_id,
        businessName: row.business_name,
        phoneNumber: row.phone_number,
        bestPosition: meilleure(row.grid_points),
        // `null` au premier relevé : l'évolution disparaît du SMS.
        previousPosition: meilleure(row.grid_points_precedent),
        callsGenerated: mesure ? appels : null,
        directionsGenerated: mesure ? itineraires : null,
        pendingReviews: Number(row.pending_reviews),
        brandName: (row.brand_name as string | null) ?? null,
      } as WeeklyStatsRecord;
    });
  },

  async findAgencyByDomain(domain) {
    const r = await q("SELECT * FROM agency_settings WHERE custom_domain = $1", [domain]);
    if (!r[0]) return null;
    const a = r[0] as Record<string, unknown>;
    return {
      customDomain: a.custom_domain,
      brandName: a.brand_name ?? null,
      logoUrl: a.logo_url ?? null,
      primaryColor: a.primary_color,
      supportEmail: a.support_email ?? null,
    } as AgencyBrandingRecord;
  },
};
