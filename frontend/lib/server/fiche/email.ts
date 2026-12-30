// PAS de `import "server-only"` : même raison que les autres modules de
// lib/server/ — voir la note détaillée dans ai/openai.ts.
import { CHAMPS_FICHE, type InfosFiche } from "@/lib/ficheInfos";
import { PLANS } from "@/lib/data";
import type { EmailMessage } from "@/lib/server/email/sender";
import { SITE_URL } from "@/lib/site";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Même habillage que les autres messages au client : un bouton, puis notre signature. */
export function auClient(to: string, subject: string, lignes: string[], bouton: { texte: string; lien: string }): EmailMessage {
  return {
    to,
    subject,
    text: [
      ...lignes.flatMap((l) => [l, ""]),
      `${bouton.texte} : ${bouton.lien}`,
      "",
      "Une question ? Répondez à ce message, une personne vous lira.",
      "— MapArtisans",
    ].join("\n"),
    html: [
      '<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.55;color:#141821;max-width:520px">',
      ...lignes.map((l) => `<p>${esc(l)}</p>`),
      `<p><a href="${esc(bouton.lien)}" style="display:inline-block;background:#7c3aed;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600">${esc(bouton.texte)}</a></p>`,
      '<p style="font-size:13px;color:#4c5160">Une question ? Répondez à ce message, une personne vous lira.<br>— MapArtisans</p>',
      "</div>",
    ].join("\n"),
  };
}

/** Le premier paiement est encaissé : il nous manque ses informations. */
export function composeEmailInfos(input: {
  to: string;
  companyName: string;
  lien: string;
  relance?: boolean;
}): EmailMessage {
  return auClient(
    input.to,
    input.relance ? "Rappel : il nous manque vos réponses pour votre fiche Google" : "Votre fiche Google : à vous de répondre, nous faisons le reste",
    [
      input.relance
        ? `Nous attendons vos réponses pour préparer la fiche Google de ${input.companyName}.`
        : `Merci, votre paiement est reçu. Nous préparons la fiche Google de ${input.companyName}.`,
      "Répondez à quelques questions : adresse, horaires, services. Cinq minutes suffisent.",
      "Envoyez-nous aussi vos plus belles photos en réponse à ce message.",
      "Ne nous donnez jamais de mot de passe.",
    ],
    { texte: "Répondre aux questions", lien: input.lien },
  );
}

export function composeEmailPrete(input: {
  to: string;
  companyName: string;
  /** Sa fiche est-elle déjà dans son tableau de bord ? Sinon rien ne démarre. */
  rattachee: boolean;
}): EmailMessage {
  return auClient(
    input.to,
    "Votre fiche Google est en ligne",
    [
      `La fiche Google de ${input.companyName} est en ligne, avec vos informations.`,
      input.rattachee
        ? "Prochaine étape : les avis. Notez vos clients servis dans votre tableau de bord, la demande part toute seule."
        : "Dernière étape : retrouvez-la par son nom dans votre tableau de bord. Le suivi de votre position et les demandes d'avis commencent alors.",
    ],
    { texte: "Ouvrir mon tableau de bord", lien: `${SITE_URL}/tableau-de-bord` },
  );
}

/** À nous. L'adresse du client est ici et non dans la console, qui n'en montre aucune. */
export function composeEmailPourNous(input: {
  to: string;
  companyName: string;
  planId: string;
  emailClient: string;
  /** `null` : il vient de payer et n'a pas encore répondu. */
  infos: InfosFiche | null;
}): EmailMessage {
  const lien = `${SITE_URL}/admin/fiches`;
  const palier = PLANS.find((p) => p.id === input.planId)?.name ?? input.planId;
  const { infos } = input;
  const lignes = infos
    ? [
        infos.dejaFiche ? "Il a déjà une fiche : à mettre à jour." : "Il n'a pas de fiche : à créer.",
        ...CHAMPS_FICHE.filter((c) => infos[c.cle]).map((c) => `${c.label} : ${infos[c.cle]}`),
      ]
    : ["Premier mois encaissé. Nous lui avons demandé ses informations : rien à faire avant sa réponse."];
  const entete = `${input.companyName}, formule ${palier}, ${input.emailClient}`;
  return {
    to: input.to,
    subject: infos
      ? `Fiche à préparer maintenant : ${input.companyName}`
      : `${input.companyName} a payé son premier mois`,
    text: [entete, "", ...lignes, "", lien].join("\n"),
    html: `<p><strong>${esc(entete)}</strong></p>${lignes.map((l) => `<p style="white-space:pre-wrap">${esc(l)}</p>`).join("")}<p><a href="${lien}">Ouvrir la liste</a></p>`,
  };
}
