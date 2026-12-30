import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { getRepo } from "@/lib/server/repo";
import {
  arreterAbonnementRemplace,
  retenirDerniereCarte,
  verifierSignature,
} from "@/lib/server/paiement/stripe";
import {
  prevenirPaiementRefuse,
  signalerArret,
  signalerReprise,
} from "@/lib/server/paiement/arret";
import { envoyerBienvenue } from "@/lib/server/email/bienvenue";
import { resolveEmailSender } from "@/lib/server/email/sender";
import { emettreFacture } from "@/lib/server/billing/emission";
import { lancerPreparation } from "@/lib/server/fiche/preparation";
import { PLANS, lirePeriode, prixCentimes, type Periode, type PlanId } from "@/lib/data";

export const runtime = "nodejs";
// Jamais mise en cache : chaque événement est unique et doit atteindre le code.
export const dynamic = "force-dynamic";

/**
 * Webhook Stripe.
 *
 * TROIS RÈGLES QUI GOUVERNENT CETTE ROUTE
 *
 * 1. **La signature d'abord, rien avant.** L'adresse est publique. Sans
 *    vérification, n'importe qui poste un faux `checkout.session.completed` et
 *    s'active un abonnement gratuit. La signature est la SEULE chose qui
 *    distingue Stripe d'un inconnu — elle est donc vérifiée avant même de
 *    regarder le type d'événement.
 *
 * 2. **Le corps brut, jamais reparsé.** `request.text()` et non `.json()` :
 *    la signature porte sur les octets exacts. Un `JSON.parse` suivi d'une
 *    re-sérialisation change les espaces et invalide la vérification.
 *
 * 3. **Répondre 200 vite, et une seule fois par événement.** Stripe abandonne
 *    après quelques secondes et rejoue pendant trois jours tant qu'il n'a pas
 *    de 200. Un traitement lent provoque donc des rejeux — d'où le verrou
 *    d'idempotence, posé avant tout travail.
 */
export async function POST(request: NextRequest) {
  const corpsBrut = await request.text();
  const signature = request.headers.get("stripe-signature");

  let evenement: Stripe.Event;
  try {
    evenement = verifierSignature(corpsBrut, signature);
  } catch (err) {
    const raison = err instanceof Error ? err.message : String(err);
    console.error(`[stripe] signature refusée : ${raison}`);
    // 400 et non 500 : ce n'est pas une panne de notre côté, c'est un appel
    // qui ne vient pas de Stripe. Stripe, lui, ne rejoue pas les 400.
    return NextResponse.json({ error: "Signature invalide." }, { status: 400 });
  }

  const repo = getRepo();

  // Verrou d'idempotence AVANT tout travail. Si l'événement a déjà été traité,
  // on répond 200 sans rien refaire : c'est ce que Stripe attend, et cela
  // arrête les rejeux.
  const nouveau = await repo.marquerEvenementStripe(evenement.id, evenement.type);
  if (!nouveau) {
    return NextResponse.json({ recu: true, deja: true });
  }

  try {
    await traiter(evenement, repo);
  } catch (err) {
    const raison = err instanceof Error ? err.message : String(err);
    // Journalisé et renvoyé en 500 : Stripe rejouera. L'événement reste
    // marqué comme traité, ce qui est un compromis assumé — un rejeu ne
    // corrigerait pas une erreur de notre code, et provisionnerait deux fois
    // si l'échec était partiel. L'alerte dans les journaux est le bon endroit
    // pour intervenir à la main.
    console.error(`[stripe] ${evenement.type} (${evenement.id}) en échec : ${raison}`);
    return NextResponse.json({ error: "Traitement échoué." }, { status: 500 });
  }

  return NextResponse.json({ recu: true });
}

async function traiter(evenement: Stripe.Event, repo: ReturnType<typeof getRepo>) {
  switch (evenement.type) {
    case "checkout.session.completed": {
      const session = evenement.data.object as Stripe.Checkout.Session;
      // `client_reference_id` porte NOTRE identifiant utilisateur. L'e-mail ne
      // suffirait pas : le client peut en saisir un autre chez Stripe.
      const userId = session.client_reference_id;
      if (!userId) {
        throw new Error(`Session ${session.id} sans client_reference_id.`);
      }

      const abonnementId = identifiant(session.subscription);
      const avant = await repo.findCompanyForUser(userId);
      const ancien = avant?.stripeSubscriptionId ?? null;
      const periode = lirePeriode(session.metadata?.periode);
      // Le reste de l'ancienne formule est un avoir, sauf s'il a déjà été déduit
      // du prix, ou s'il n'a jamais été payé.
      const avoir =
        avant?.subscriptionStatus === "active" && session.metadata?.resteDeduit !== "oui";
      await repo.majAbonnement({
        userId,
        statut: "active",
        stripeCustomerId: identifiant(session.customer),
        stripeSubscriptionId: abonnementId,
        planId: session.metadata?.planId ?? null,
        periode,
      });
      if (abonnementId) await retenirDerniereCarte(abonnementId);
      if (avant) await signalerReprise(repo, avant);

      const utilisateur = await repo.findUserById(userId);

      // Il a changé de formule. Le nouvel abonnement est enregistré AVANT d'arrêter
      // l'ancien : Stripe nous annoncera cet arrêt, et il ne doit couper personne.
      if (ancien && abonnementId && ancien !== abonnementId) {
        if (!(await arreterAbonnementRemplace(ancien, { avoir }))) {
          await signalerDoublePrelevement(ancien, utilisateur?.email ?? userId);
        }
      }

      if (utilisateur) {
        /*
         * L'échec d'envoi ne relève pas : l'abonnement est ouvert. Faire échouer
         * le webhook ferait rejouer l'événement pour un e-mail non parti.
         *
         * Le palier, son prix et la date du premier prélèvement accompagnent le
         * message. Un client qui ne retrouve nulle part la trace de ce qu'il a
         * accepté écrit au support — ou demande une opposition.
         *
         * La facture, elle, part à l'encaissement : voir `invoice.paid`.
         */
        const palier = PLANS.find((p) => p.id === session.metadata?.planId);
        const jours = Number(session.metadata?.joursEssai ?? 0);
        await envoyerBienvenue(
          {
            userId,
            email: utilisateur.email,
            abonnement: palier
              ? {
                  palier: palier.name,
                  montantCentimes: prixCentimes(palier, periode),
                  periode,
                  premierPrelevement:
                    jours > 0 ? new Date((evenement.created + jours * 86_400) * 1000) : null,
                }
              : null,
          },
          { repo },
        );
      }
      break;
    }

    case "invoice.paid": {
      /*
       * L'ARGENT EST ENCAISSÉ, et c'est ici seulement qu'on le sait.
       *
       * `checkout.session.completed` arrive dès la souscription, jours gratuits
       * compris. Stripe envoie aussi une facture « payée » de 0 CHF ce jour-là,
       * d'où le contrôle du montant.
       */
      const facture = evenement.data.object as Stripe.Invoice;
      if (facture.amount_paid <= 0) break;
      const { userId, planId, periode, abonnementId } = lireAbonnement(facture);
      const utilisateur = userId ? await repo.findUserById(userId) : null;
      if (!userId || !utilisateur) {
        console.error(`[stripe] facture ${facture.id} payée sans utilisateur connu.`);
        break;
      }
      const entreprise = await repo.findCompanyForUser(userId);
      /*
       * Une carte refusée puis acceptée remet le compte en règle. Deux cas ne
       * changent rien : une dernière facture réglée après résiliation, et un
       * autre abonnement que le sien — celui qu'il vient de quitter, ou celui
       * que `checkout.session.completed` est sur le point d'enregistrer.
       */
      const enCours = entreprise?.stripeSubscriptionId;
      if (
        entreprise &&
        entreprise.subscriptionStatus !== "canceled" &&
        (!enCours || !abonnementId || enCours === abonnementId)
      ) {
        await repo.majAbonnement({ userId, statut: "active", planId, periode });
        await signalerReprise(repo, entreprise);
      }

      /*
       * Une facture par encaissement, donc une par mois ou par an. Elle partait à la
       * souscription : le client en essai recevait une facture « payée » sans
       * avoir rien payé, et plus aucune ensuite.
       *
       * Le nom d'entreprise vient de la base, pas de Stripe : c'est celui que
       * l'artisan a saisi à l'inscription, et celui qu'il reconnaîtra sur sa
       * pièce comptable. `emettreFacture` ne lève jamais.
       */
      await emettreFacture({
        repo,
        userId,
        email: utilisateur.email,
        raisonSocialeClient: entreprise?.companyName ?? null,
        planId: planId ?? (entreprise?.planId as PlanId | undefined) ?? null,
        periode,
        montantCentimes: facture.amount_paid,
        stripeSessionId: facture.id ?? null,
      });
      await lancerPreparation(repo, userId);
      break;
    }

    case "invoice.payment_failed": {
      const facture = evenement.data.object as Stripe.Invoice;
      const { userId, abonnementId } = lireAbonnement(facture);
      // Seul un abonné peut être en retard. Une carte refusée AU MOMENT de
      // souscrire ne doit ni couper un essai en cours, ni rouvrir un compte résilié.
      const statut = userId
        ? (await repo.findCompanyForUser(userId))?.subscriptionStatus
        : undefined;
      if (
        userId &&
        (statut === "active" || statut === "past_due") &&
        (await estLeSien(repo, userId, abonnementId))
      ) {
        await repo.majAbonnement({ userId, statut: "past_due" });
        // Au premier refus seulement : Stripe réessaie plusieurs fois.
        if (statut === "active") {
          await prevenirPaiementRefuse(repo, userId, facture.hosted_invoice_url ?? null);
        }
      }
      break;
    }

    case "customer.subscription.deleted": {
      // Absent de la spécification d'origine, et pourtant indispensable :
      // sans lui, un abonnement résilié chez Stripe resterait « actif » chez
      // nous, et le client continuerait d'être servi sans payer.
      const abonnement = evenement.data.object as Stripe.Subscription;
      const userId = abonnement.metadata?.userId ?? null;
      if (userId && (await estLeSien(repo, userId, abonnement.id))) {
        const avant = await repo.findCompanyForUser(userId);
        await repo.majAbonnement({ userId, statut: "canceled" });
        if (avant && avant.subscriptionStatus !== "canceled") {
          await signalerArret(
            repo,
            avant,
            avant.subscriptionStatus === "past_due" ? "impaye" : "resilie",
          );
        }
      }
      break;
    }

    default:
      // Les autres événements sont acceptés sans traitement : Stripe en envoie
      // beaucoup, et répondre 200 évite des rejeux inutiles.
      break;
  }
}

const identifiant = (objet: string | { id: string } | null | undefined): string | null =>
  typeof objet === "string" ? objet : (objet?.id ?? null);

/** L'abonnement est-il celui en cours ? Un ancien, remplacé, ne coupe personne. */
async function estLeSien(
  repo: ReturnType<typeof getRepo>,
  userId: string,
  abonnementId: string | null,
): Promise<boolean> {
  const enCours = (await repo.findCompanyForUser(userId))?.stripeSubscriptionId;
  return !enCours || !abonnementId || enCours === abonnementId;
}

/** Il paierait deux formules : une personne doit arrêter l'ancienne chez Stripe. */
async function signalerDoublePrelevement(abonnementId: string, client: string): Promise<void> {
  const to = process.env.FACTURATION_EMAIL?.trim();
  if (!to) return;
  const texte = `${client} a changé de formule, mais l'ancien abonnement ${abonnementId} n'a pas pu être arrêté. Annulez-le dans Stripe, sinon il paiera deux fois.`;
  try {
    await resolveEmailSender().send({
      to,
      subject: "À faire dans Stripe : arrêter un ancien abonnement",
      text: texte,
      html: `<p>${texte}</p>`,
    });
  } catch (erreur) {
    console.error("[stripe] alerte non envoyée :", erreur);
  }
}

/**
 * Le client, la formule et l'abonnement derrière une facture.
 *
 * Par les métadonnées de l'abonnement, posées à la création de la session.
 * L'e-mail de la facture ne conviendrait pas : le client peut en saisir un
 * autre chez Stripe, et on passerait un compte en impayé au mauvais nom.
 *
 * Stripe a déplacé ces informations sous `parent` en 2025. La forme reçue dépend
 * de la version réglée sur le webhook, pas de la nôtre : on lit les deux.
 */
function lireAbonnement(facture: Stripe.Invoice): {
  userId: string | null;
  planId: PlanId | null;
  periode: Periode;
  abonnementId: string | null;
} {
  const ancienne = facture as unknown as {
    subscription?: string | { id: string } | null;
    subscription_details?: { metadata?: Record<string, string> | null } | null;
  };
  const details = facture.parent?.subscription_details;
  const meta = details?.metadata ?? ancienne.subscription_details?.metadata;
  return {
    userId: meta?.userId ?? null,
    planId: PLANS.find((p) => p.id === meta?.planId)?.id ?? null,
    periode: lirePeriode(meta?.periode),
    abonnementId: identifiant(details?.subscription ?? ancienne.subscription),
  };
}
