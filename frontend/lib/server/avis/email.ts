// PAS de `import "server-only"` : même raison que les autres modules de
// lib/server/ — voir la note détaillée dans ai/openai.ts.
import type { EmailMessage } from "@/lib/server/email/sender";
import { SITE_URL } from "@/lib/site";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const etoiles = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);

interface AvisEmail {
  businessName: string;
  reviewerName: string | null;
  rating: number;
  comment: string | null;
  reponse: string;
}

/** L'avis et la réponse proposée, au client : il dit OK, change ou refuse. */
export function composeEmailAccord(
  input: AvisEmail & { to: string; lien: string; relance?: boolean },
): EmailMessage {
  const auteur = input.reviewerName ?? "Un client";
  const avis = input.comment ?? "(Une note, sans texte.)";
  const attente = "Rien ne part sur Google sans votre OK.";
  return {
    to: input.to,
    // La note est dans l'objet : c'est elle qui dit s'il faut lire tout de suite.
    subject: `${input.relance ? "Rappel : votre" : "Votre"} OK pour répondre à un avis ${input.rating} étoile${input.rating > 1 ? "s" : ""}`,
    text: [
      `${auteur} a laissé un avis à ${input.businessName} : ${input.rating}/5`,
      avis,
      "",
      "Notre réponse :",
      "----------",
      input.reponse,
      "----------",
      "",
      `Dire OK, la changer ou ne pas répondre : ${input.lien}`,
      "",
      attente,
      "",
      "Une question ? Répondez à ce message, une personne vous lira.",
      "— MapArtisans",
    ].join("\n"),
    html: [
      '<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.55;color:#141821;max-width:520px">',
      `<p><strong>${esc(auteur)}</strong> a laissé un avis à ${esc(input.businessName)} :</p>`,
      `<div style="border-left:3px solid #d1d5db;padding:2px 14px"><span style="color:#b45309;letter-spacing:2px">${etoiles(input.rating)}</span><br><span style="white-space:pre-wrap">${esc(avis)}</span></div>`,
      "<p>Notre réponse :</p>",
      `<div style="border:1px solid #ddd6fe;background:#f5f3ff;border-radius:10px;padding:14px 16px;white-space:pre-wrap">${esc(input.reponse)}</div>`,
      `<p><a href="${esc(input.lien)}" style="display:inline-block;background:#7c3aed;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600">Dire OK ou la changer</a></p>`,
      `<p>${attente}</p>`,
      `<p style="font-size:13px;color:#4c5160">Une question ? Répondez à ce message, une personne vous lira.<br>— MapArtisans</p>`,
      "</div>",
    ].join("\n"),
  };
}

/** À nous : le client a dit OK, il reste à coller la réponse sur Google. */
export function composeEmailAPublier(input: AvisEmail & { to: string }): EmailMessage {
  const lien = `${SITE_URL}/admin/avis`;
  const quoi = `${input.reviewerName ?? "Client Google"}, ${input.rating}/5 : ${input.comment ?? "sans texte"}`;
  return {
    to: input.to,
    subject: `OK reçu : une réponse à publier pour ${input.businessName}`,
    text: [quoi, "", "Texte accepté :", input.reponse, "", lien].join("\n"),
    html: `<p>${esc(quoi)}</p><p><strong>Texte accepté :</strong></p><p style="white-space:pre-wrap">${esc(input.reponse)}</p><p><a href="${lien}">Ouvrir la liste</a></p>`,
  };
}
