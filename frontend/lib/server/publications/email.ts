// PAS de `import "server-only"` : importé par workers/, hors du bundler Next.
import { SITE_URL } from "@/lib/site";
import type { EmailMessage } from "@/lib/server/email/sender";
import { lienWhatsApp } from "@/lib/partage";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const ACCORD =
  "Vous nous avez confié votre fiche et vos réseaux ? Répondez « oui » et nous la mettons en ligne.";

/**
 * La publication de la semaine, à relire.
 *
 * Elle ne part PAS toute seule, et le message le dit : soit le client répond
 * « oui » et nous la mettons en ligne, soit il la colle lui-même. Laisser
 * entendre autre chose ferait croire à une fiche alimentée alors qu'elle ne
 * l'est pas.
 */
export function composeEmailPublication(input: {
  to: string;
  businessName: string;
  contenu: string;
}): EmailMessage {
  const whatsapp = lienWhatsApp(input.contenu);
  const tableau = `${SITE_URL}/tableau-de-bord`;
  const etapes = [
    "Relisez le texte et changez ce que vous voulez.",
    "Copiez-le.",
    "Cherchez le nom de votre entreprise sur Google avec le compte qui gère votre fiche, puis ajoutez une publication et collez.",
  ];
  return {
    to: input.to,
    subject: "Votre publication Google est prête",
    text: [
      `Voici une publication pour ${input.businessName}. Elle n'est pas encore en ligne.`,
      "",
      "----------",
      input.contenu,
      "----------",
      "",
      ACCORD,
      "",
      "Vous préférez la publier vous-même :",
      ...etapes.map((e, i) => `${i + 1}. ${e}`),
      "",
      `L'envoyer sur WhatsApp : ${whatsapp}`,
      `La modifier ou en demander une autre : ${tableau}`,
      "",
      "Une question ? Répondez à ce message, une personne vous lira.",
      "",
      "— MapArtisans",
    ].join("\n"),
    html: [
      '<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.55;color:#141821;max-width:520px">',
      `<p>Voici une publication pour <strong>${esc(input.businessName)}</strong>. Elle n'est pas encore en ligne.</p>`,
      `<div style="border:1px solid #ddd6fe;background:#f5f3ff;border-radius:10px;padding:14px 16px;white-space:pre-wrap">${esc(input.contenu)}</div>`,
      `<p><strong>${ACCORD}</strong></p>`,
      "<p>Vous préférez la publier vous-même :</p>",
      `<ol style="padding-left:20px">${etapes.map((e) => `<li>${esc(e)}</li>`).join("")}</ol>`,
      `<p><a href="${esc(whatsapp)}" style="display:inline-block;background:#7c3aed;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600">L'envoyer sur WhatsApp</a></p>`,
      `<p><a href="${esc(tableau)}">La modifier ou en demander une autre</a></p>`,
      `<p style="font-size:13px;color:#4c5160">Une question ? Répondez à ce message, une personne vous lira.<br>— MapArtisans</p>`,
      "</div>",
    ].join("\n"),
  };
}
