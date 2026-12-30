// PAS de `import "server-only"` : même raison que les autres modules de
// lib/server/ — voir la note détaillée dans ai/openai.ts.
import Stripe from "stripe";
import { PLANS, prixCentimes, type Periode, type PlanId } from "@/lib/data";

/**
 * Passerelle Stripe.
 *
 * TROIS DÉCISIONS QUI NE SONT PAS DANS LA SPÉCIFICATION D'ORIGINE
 *
 * 1. **Les prix viennent de PLANS, pas de Stripe.** Un identifiant de tarif
 *    créé dans le tableau de bord Stripe deviendrait une seconde source de
 *    vérité : le jour où l'un des deux change, la page de tarifs et le
 *    prélèvement divergent — et le client a raison contre nous.
 *
 * 2. **Souscrire demande la carte ; essayer, non.** L'essai sans carte vit dans
 *    l'application, avant tout passage chez Stripe. La carte n'était demandée
 *    nulle part : à la fin des jours gratuits, chaque prélèvement échouait et
 *    aucun client n'aurait jamais payé.
 *
 * 3. **Le webhook est idempotent.** Stripe rejoue un événement jusqu'à trois
 *    jours s'il ne reçoit pas de 200 — un réseau qui tremble suffit. Traiter
 *    deux fois le même paiement provisionnerait deux fois.
 */

let client: Stripe | null = null;

export function getStripe(): Stripe {
  if (client) return client;
  const cle = process.env.STRIPE_SECRET_KEY?.trim();
  if (!cle) {
    throw new Error(
      "STRIPE_SECRET_KEY absente. Aucun repli n'est prévu : une passerelle de " +
        "paiement qui démarre sans clé accepterait des commandes qu'aucun " +
        "prélèvement ne suivrait.",
    );
  }
  // `rk_` est accepté au même titre que `sk_` : une clé restreinte est une
  // clé secrète à permissions limitées, et c'est la pratique recommandée par
  // Stripe. La refuser poussait à utiliser une clé toute-puissante là où le
  // moindre privilège suffit.
  //
  // Elle doit porter au minimum, en écriture : Checkout Sessions, Customers,
  // Subscriptions, Coupons, Customer portal ; et en lecture : Invoices.
  // Une permission manquante ne se voit qu'au premier appel —
  // aucune vérification locale ne peut l'anticiper.
  if (!/^(sk|rk)_(test|live)_/.test(cle)) {
    throw new Error(
      `STRIPE_SECRET_KEY invalide : préfixe « ${cle.slice(0, 3)} » inconnu. ` +
        `Attendu « sk_test_ », « sk_live_ », « rk_test_ » ou « rk_live_ ». ` +
        `Une clé publiable (pk_) ne fonctionnera pas côté serveur.`,
    );
  }

  if (!estEnModeTest()) {
    // Pas un refus : c'est une décision d'exploitation, pas une erreur. Mais
    // elle doit se voir dans les journaux — une clé réelle branchée par
    // inadvertance prélève de vrais clients sur un tunnel jamais éprouvé.
    console.warn(
      "[stripe] CLÉ EN MODE RÉEL. Les paiements seront réellement prélevés. " +
        "Utilisez une clé de test tant que le tunnel n'a pas été éprouvé de bout en bout.",
    );
  }
  client = new Stripe(cle, { apiVersion: "2026-08-26.dahlia" });
  return client;
}

/**
 * La clé configurée est-elle une clé de test ?
 *
 * Couvre les quatre préfixes : `sk_test_`, `rk_test_` sont des clés d'essai ;
 * `sk_live_`, `rk_live_` prélèvent réellement.
 */
/**
 * Le paiement est-il ouvert ?
 *
 * Sert à ne PAS afficher un bouton d'achat qui ne mènera nulle part : un
 * client qui clique et voit une erreur conclut que le produit ne sait pas
 * encaisser, ce qui est exactement ce qu'on ne veut pas suggérer au moment de
 * l'achat.
 */
export function stripeConfigure(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.STRIPE_SECRET_KEY?.trim());
}

export function estEnModeTest(): boolean {
  return /^(sk|rk)_test_/.test(process.env.STRIPE_SECRET_KEY ?? "");
}

export interface DemandeCheckout {
  planId: PlanId;
  periode: Periode;
  userId: string;
  email: string;
  /** Jours gratuits avant le premier prélèvement : voir `joursOfferts`. */
  joursEssai: number;
  /** Identifiant client Stripe existant, s'il y en a un. */
  stripeCustomerId?: string | null;
  /** Abonnement en règle que celui-ci remplace : son reste est déduit. */
  abonnementRemplace?: string | null;
  baseUrl: string;
}

/** Le client Stripe enregistré n'existe pas avec la clé en service (essai puis réel). */
function clientInconnu(erreur: unknown): boolean {
  const e = erreur as { code?: string; param?: string } | null;
  return e?.code === "resource_missing" && e.param === "customer";
}

/** Part payée et pas encore utilisée d'un abonnement, en centimes. */
async function resteNonUtilise(abonnementId: string): Promise<number> {
  const abonnement = await getStripe().subscriptions.retrieve(abonnementId);
  const ligne = abonnement.items.data[0];
  // Pendant les jours gratuits, rien n'a été payé.
  if (abonnement.status !== "active" || !ligne) return 0;
  const { current_period_start: debut, current_period_end: fin } = ligne;
  const part = Math.min(1, (fin - Date.now() / 1000) / (fin - debut));
  return part > 0 ? Math.floor((ligne.price.unit_amount ?? 0) * part) : 0;
}

/** En dessous de 50 centimes, Stripe refuse d'encaisser. */
const ENCAISSEMENT_MIN = 50;

/**
 * Déduit tout de suite ce qui reste de l'ancienne formule.
 *
 * Laissé en avoir, ce reste ne servirait qu'au paiement suivant : à l'année,
 * dans douze mois. Il y reste seulement s'il dépasse le nouveau prix, ou si le
 * calcul échoue. `null` dans ces deux cas : voir `arreterAbonnementRemplace`.
 */
async function bonPourLeReste(abonnementId: string, prix: number): Promise<string | null> {
  try {
    const reste = await resteNonUtilise(abonnementId);
    if (reste <= 0 || prix - reste < ENCAISSEMENT_MIN) return null;
    const bon = await getStripe().coupons.create({
      amount_off: reste,
      currency: "chf",
      duration: "once",
      max_redemptions: 1,
      // La page de paiement expire au bout de vingt-quatre heures.
      redeem_by: Math.floor(Date.now() / 1000) + 2 * 86_400,
      name: "Reste de votre formule actuelle",
    });
    return bon.id;
  } catch (erreur) {
    console.error(`[stripe] reste de ${abonnementId} non déduit, il deviendra un avoir :`, erreur);
    return null;
  }
}

/**
 * Crée une session Checkout.
 *
 * `client_reference_id` porte notre identifiant utilisateur : c'est lui que le
 * webhook retrouvera pour savoir QUI vient de payer. Sans lui, il faudrait
 * deviner à partir de l'e-mail, qui peut différer de celui du compte.
 */
export async function creerSessionCheckout(
  demande: DemandeCheckout,
): Promise<{ url: string; sessionId: string }> {
  const plan = PLANS.find((p) => p.id === demande.planId);
  if (!plan) throw new Error(`Formule inconnue : ${demande.planId}`);
  const { periode, abonnementRemplace } = demande;
  const prix = prixCentimes(plan, periode);
  const bon = abonnementRemplace ? await bonPourLeReste(abonnementRemplace, prix) : null;
  const commun = { planId: plan.id, periode, userId: demande.userId };

  const ouvrir = (customer: string | null) =>
    getStripe().checkout.sessions.create({
      mode: "subscription",
      // Notre identifiant, transporté jusqu'au webhook.
      client_reference_id: demande.userId,
      // Le même client Stripe d'une formule à l'autre : c'est sur lui que se
      // reporte un avoir.
      ...(customer ? { customer } : { customer_email: demande.email }),
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "chf",
            // Centimes : Stripe ne travaille qu'en entiers, et un montant
            // flottant introduirait des écarts d'arrondi sur la facturation.
            unit_amount: prix,
            recurring: { interval: periode === "an" ? "year" : "month" },
            product_data: {
              name: `MapArtisans — ${plan.name}`,
              description: plan.audience,
            },
          },
        },
      ],
      ...(bon && { discounts: [{ coupon: bon }] }),
      subscription_data: {
        // Stripe refuse zéro : sans essai, le champ est absent et le premier
        // paiement a lieu tout de suite.
        ...(demande.joursEssai > 0 && { trial_period_days: demande.joursEssai }),
        metadata: commun,
      },
      // Avec ou sans jours gratuits : voir la décision 2 en tête de fichier.
      payment_method_collection: "always",
      metadata: {
        ...commun,
        joursEssai: String(demande.joursEssai),
        resteDeduit: bon ? "oui" : "non",
      },
      success_url: `${demande.baseUrl}/tableau-de-bord?abonnement=actif`,
      cancel_url: `${demande.baseUrl}/abonnement`,
      locale: "fr",
    });

  const connu = demande.stripeCustomerId ?? null;
  const session = await ouvrir(connu).catch((erreur) => {
    if (connu && clientInconnu(erreur)) return ouvrir(null);
    throw erreur;
  });

  if (!session.url) throw new Error("Stripe n'a pas renvoyé d'URL de paiement.");
  return { url: session.url, sessionId: session.id };
}

/**
 * Arrête l'ancien abonnement d'un client qui vient de changer de formule.
 *
 * Avec `avoir`, le reste de l'ancien est déduit des prélèvements suivants. Sans,
 * il l'a déjà été (`bonPourLeReste`), ou l'ancien était impayé : Stripe ferait
 * quand même un avoir, sur une période jamais encaissée.
 *
 * `false` s'il faut l'arrêter à la main : sans cela le client paierait deux
 * formules.
 */
export async function arreterAbonnementRemplace(
  abonnementId: string,
  { avoir }: { avoir: boolean },
): Promise<boolean> {
  try {
    await getStripe().subscriptions.cancel(abonnementId, { prorate: avoir, invoice_now: avoir });
    return true;
  } catch (erreur) {
    // Déjà arrêté, ou créé avec une autre clé : rien ne sera prélevé.
    if ((erreur as { code?: string }).code === "resource_missing") return true;
    console.error(`[stripe] ancien abonnement ${abonnementId} non arrêté :`, erreur);
    return false;
  }
}

/**
 * La carte qui règle un paiement devient celle des suivants.
 *
 * Stripe ne le fait pas de lui-même : un client qui réglait un refus avec une
 * nouvelle carte aurait vu l'ancienne refusée de nouveau à l'échéance suivante.
 * Ne lève pas : l'abonnement est ouvert, et ce réglage n'y change rien.
 */
export async function retenirDerniereCarte(abonnementId: string): Promise<void> {
  try {
    await getStripe().subscriptions.update(abonnementId, {
      payment_settings: { save_default_payment_method: "on_subscription" },
    });
  } catch (erreur) {
    console.error(`[stripe] carte non retenue pour ${abonnementId} :`, erreur);
  }
}

/**
 * Page de Stripe pour régler la facture refusée, avec n'importe quelle carte.
 *
 * L'espace client ne suffit pas : y changer sa carte ne règle pas la facture en
 * attente, et le client aurait attendu la prochaine tentative, services coupés.
 */
export async function pagePourRegler(abonnementId: string): Promise<string | null> {
  const { latest_invoice: facture } = await getStripe().subscriptions.retrieve(abonnementId, {
    expand: ["latest_invoice"],
  });
  return facture && typeof facture === "object" && facture.status === "open"
    ? (facture.hosted_invoice_url ?? null)
    : null;
}

/** Page de Stripe où le client change sa carte, retrouve ses paiements et résilie. */
export async function ouvrirEspaceClient(customer: string, baseUrl: string): Promise<string> {
  const session = await getStripe().billingPortal.sessions.create({
    customer,
    return_url: `${baseUrl}/tableau-de-bord`,
    locale: "fr",
  });
  return session.url;
}

/**
 * Vérifie la signature d'un webhook.
 *
 * SANS CETTE VÉRIFICATION, LA ROUTE EST UNE PORTE OUVERTE
 *
 * L'adresse du webhook est publique. N'importe qui peut y poster un faux
 * `checkout.session.completed` et activer gratuitement un abonnement. La
 * signature est la SEULE chose qui distingue Stripe d'un inconnu.
 *
 * Le corps doit être le TEXTE BRUT reçu : `JSON.parse` puis re-sérialisation
 * change les espaces et invalide la signature.
 */
export function verifierSignature(corpsBrut: string, signature: string | null): Stripe.Event {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret) {
    throw new Error(
      "STRIPE_WEBHOOK_SECRET absente. Sans elle, la route accepterait n'importe " +
        "quel appel prétendant venir de Stripe.",
    );
  }
  if (!signature) throw new Error("Signature absente de la requête.");
  return getStripe().webhooks.constructEvent(corpsBrut, signature, secret);
}
