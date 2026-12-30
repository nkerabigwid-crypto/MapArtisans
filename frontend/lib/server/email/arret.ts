// PAS de `import "server-only"` : importé par workers/, hors du bundler Next.
import { auClient } from "@/lib/server/fiche/email";
import type { EmailMessage } from "@/lib/server/email/sender";
import { SITE_URL } from "@/lib/site";

const jour = (d: Date) =>
  d.toLocaleDateString("fr-CH", { timeZone: "Europe/Zurich", day: "numeric", month: "long" });

/** Au premier refus. Les tentatives suivantes n'écrivent plus. */
export function composePaiementRefuse(input: {
  to: string;
  companyName: string;
  arretLe: Date;
  /** Page de Stripe pour régler ce paiement, sans se connecter. */
  lienPaiement: string | null;
}): EmailMessage {
  return auClient(
    input.to,
    `Paiement refusé : à régler avant le ${jour(input.arretLe)}`,
    [
      `Le paiement de votre abonnement pour ${input.companyName} n'est pas passé.`,
      `Sans paiement, tous nos services s'arrêtent le ${jour(input.arretLe)}. D'ici là, rien ne change.`,
    ],
    { texte: "Payer maintenant", lien: input.lienPaiement ?? `${SITE_URL}/tableau-de-bord` },
  );
}

export function composeArret(input: {
  to: string;
  companyName: string;
  impaye: boolean;
}): EmailMessage {
  return auClient(
    input.to,
    "Nos services sont arrêtés",
    [
      input.impaye
        ? `Votre paiement n'est pas passé : nos services pour ${input.companyName} sont arrêtés.`
        : `Votre abonnement pour ${input.companyName} est terminé : nos services sont arrêtés.`,
      "Demandes d'avis, réponses, suivi de position, publications, assistant et travail sur votre fiche : tout est en pause.",
      "Votre fiche Google et vos avis restent à vous. Rien n'est supprimé, et tout reprend dès votre paiement.",
    ],
    input.impaye
      ? { texte: "Payer maintenant", lien: `${SITE_URL}/tableau-de-bord` }
      : { texte: "Reprendre un abonnement", lien: `${SITE_URL}/abonnement` },
  );
}

/** À nous : une partie du travail se fait à la main, et aucun programme ne peut l'arrêter. */
export function composeArretPourNous(input: {
  to: string;
  companyName: string;
  emailClient: string;
  evenement: "impaye" | "resilie" | "reprise";
}): EmailMessage {
  const { companyName } = input;
  const [sujet, ...lignes] = {
    impaye: [
      `Arrêter le travail : ${companyName} n'a pas payé`,
      "Son délai est passé. Ce que le site fait tout seul est déjà arrêté.",
      "À arrêter à la main : sa fiche Google, ses réponses aux avis, ses réseaux.",
    ],
    resilie: [
      `Arrêter le travail : ${companyName} n'a plus d'abonnement`,
      "Ce que le site fait tout seul est déjà arrêté.",
      "À arrêter à la main : sa fiche Google, ses réponses aux avis, ses réseaux.",
    ],
    reprise: [
      `Reprendre le travail : ${companyName} a payé`,
      "Le site a repris tout seul.",
      "À reprendre à la main : sa fiche Google, ses réponses aux avis, ses réseaux.",
    ],
  }[input.evenement];
  const corps = [...lignes, `Son adresse : ${input.emailClient}`];
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return {
    to: input.to,
    subject: sujet,
    text: corps.join("\n\n"),
    html: corps.map((l) => `<p>${esc(l)}</p>`).join("\n"),
  };
}
