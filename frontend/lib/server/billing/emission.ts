// PAS de `import "server-only"` : même raison que les autres modules de
// lib/server/ — voir la note détaillée dans ai/openai.ts.
import { genererFacturePdf } from "./invoice";
import { emetteurCourant, regimeTvaCourant } from "./config";
import { resolveEmailSender, type EmailSender } from "@/lib/server/email/sender";
import { PLANS, prixCentimes, type Periode, type PlanId } from "@/lib/data";
import type { Repo } from "@/lib/server/repo";

/**
 * Émission d'une facture après encaissement.
 *
 * CE MODULE EXISTE PARCE QUE PERSONNE N'APPELAIT LE GÉNÉRATEUR
 *
 * `genererFacturePdf`, la numérotation et la configuration de l'émetteur
 * étaient écrites et testées, et n'étaient importées par aucun code de
 * production. Un client qui payait ne recevait donc aucune facture.
 *
 * En Suisse ce n'est pas une courtoisie : c'est la pièce comptable que le client
 * doit produire, et que le CO impose de conserver dix ans (art. 958f).
 */

export interface DepsEmission {
  sender?: EmailSender;
}

/** Ce qu'un artisan lit dans son relevé bancaire, donc ce qu'il doit relire ici. */
function designationPour(planId: PlanId, periode: Periode): string {
  const plan = PLANS.find((p) => p.id === planId);
  const duree = periode === "an" ? "1 an" : "1 mois";
  return `Abonnement MapArtisans ${plan ? `${plan.name} ` : ""}— ${duree}`;
}

function montantCentimesPour(planId: PlanId, periode: Periode): number | null {
  const plan = PLANS.find((p) => p.id === planId);
  // Un plan inconnu ne doit pas produire une facture à 0 CHF : mieux vaut ne pas
  // émettre et le voir dans les journaux qu'envoyer un document faux, qu'on ne
  // peut plus retirer de la comptabilité du client.
  return plan ? prixCentimes(plan, periode) : null;
}

/**
 * Émet la facture d'un paiement, puis la transmet au client.
 *
 * NE LÈVE JAMAIS. Appelée depuis le webhook Stripe, où une exception ferait
 * rejouer le paiement pendant trois jours pour un e-mail non parti. Le paiement
 * est encaissé et l'abonnement actif : l'échec d'émission se rattrape, la
 * facture restant en base avec `envoyee_le` à NULL.
 */
export async function emettreFacture(
  input: {
    repo: Repo;
    userId: string;
    email: string;
    /*
     * Raison sociale du CLIENT. Absente, la facture retombe sur son adresse
     * e-mail : conforme, mais un document comptable identifie une entreprise,
     * pas une boîte mail. C'est ce nom que le comptable de l'artisan cherche.
     */
    raisonSocialeClient?: string | null;
    planId: PlanId | null;
    /** Absente : au mois. */
    periode?: Periode;
    /** Somme réellement encaissée. Un changement de formule la réduit d'un avoir. */
    montantCentimes?: number;
    /** Identifiant Stripe du paiement : un message répété retrouve la même facture. */
    stripeSessionId: string | null;
  },
  deps: DepsEmission = {},
): Promise<string | null> {
  try {
    if (!input.planId) {
      console.error("[facture] paiement sans planId, aucune facture émise");
      return null;
    }
    const periode = input.periode ?? "mois";
    const auCatalogue = montantCentimesPour(input.planId, periode);
    if (auCatalogue === null) {
      console.error(`[facture] plan inconnu « ${input.planId} », aucune facture émise`);
      return null;
    }
    const montantCentimes = input.montantCentimes ?? auCatalogue;

    // Lève si l'identité légale n'est pas configurée — et c'est voulu : une
    // facture sans émetteur identifiable n'a aucune valeur, et le message
    // d'erreur nomme la variable manquante.
    const emetteur = emetteurCourant();
    const regime = regimeTvaCourant();

    const facture = await input.repo.creerFacture({
      userId: input.userId,
      clientNom: input.raisonSocialeClient?.trim() || input.email,
      clientEmail: input.email,
      designation: designationPour(input.planId, periode),
      montantCentimes,
      devise: "CHF",
      tvaIde: regime.assujetti ? regime.numeroIde : null,
      stripeSessionId: input.stripeSessionId,
    });

    const pdf = await genererFacturePdf({
      numero: facture.numero,
      emiseLe: facture.emiseLe,
      payeeLe: facture.payeeLe,
      emetteur,
      // Le client n'a pas encore d'adresse postale chez nous : l'e-mail
      // l'identifie sans ambiguïté, et une adresse inventée serait pire
      // qu'absente sur une pièce comptable.
      client: {
        raisonSociale: input.raisonSocialeClient?.trim() || input.email,
        adresse: [],
        email: input.email,
      },
      designation: facture.designation,
      montantCentimes: facture.montantCentimes,
      regime,
    });

    const sender = deps.sender ?? resolveEmailSender();
    await sender.send({
      to: input.email,
      subject: `Votre facture ${facture.numero}`,
      text:
        `Bonjour,\n\n` +
        `Votre facture ${facture.numero} est jointe à ce message.\n\n` +
        `Merci de votre confiance.\n${emetteur.marque ?? emetteur.raisonSociale}\n`,
      // Volontairement sobre : une facture se lit dans la pièce jointe, pas
      // dans un message mis en page. Un HTML chargé augmente surtout le risque
      // de finir en indésirables, là où ce courrier doit toujours arriver.
      html:
        `<p>Bonjour,</p>` +
        `<p>Votre facture <b>${facture.numero}</b> est jointe à ce message.</p>` +
        `<p>Merci de votre confiance.<br>${emetteur.marque ?? emetteur.raisonSociale}</p>`,
      attachments: [
        {
          filename: `${facture.numero}.pdf`,
          content: pdf,
          contentType: "application/pdf",
        },
      ],
    });

    await input.repo.marquerFactureEnvoyee(facture.numero);
    console.log(`[facture] ${facture.numero} émise et transmise`);
    return facture.numero;
  } catch (erreur) {
    console.error("[facture] émission échouée :", erreur);
    return null;
  }
}
