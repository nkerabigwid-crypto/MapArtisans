// PAS de `import "server-only"` : importé par workers/, hors du bundler Next.

/**
 * E-mail de bienvenue — le seul canal qui porte le lien magique.
 *
 * Pourquoi l'e-mail et pas le SMS : voir sms/welcome.ts. En résumé, l'adresse
 * est corroborée par le paiement Stripe ; le numéro de portable ne l'est pas.
 *
 * TROIS RÈGLES DE RÉDACTION, ET LEURS RAISONS
 *
 * 1. **La durée de validité est écrite dans le message.** Sans elle, l'artisan
 *    qui ouvre son e-mail le lendemain croit que le service est cassé et
 *    appelle le support. Avec elle, il sait qu'il doit en redemander un.
 *
 * 2. **Aucune image, aucun suivi d'ouverture.** Un pixel de tracking ou un logo
 *    distant chargé depuis la page transmet l'URL au serveur d'images — donc
 *    potentiellement le jeton. Le message est en texte et en HTML sobre, sans
 *    ressource externe.
 *
 * 3. **Le lien apparaît en clair, pas seulement derrière un bouton.** Les
 *    clients mail d'entreprise réécrivent les href pour les analyser ; quand la
 *    réécriture casse, l'artisan doit pouvoir copier l'adresse à la main.
 */

export interface WelcomeEmailData {
  /** URL complète produite par `magicLinkUrl()`. */
  magicLink: string;
  /** Marque affichée. `null` pour un client direct ; le nom de l'agence sinon. */
  brandName?: string | null;
  /** Durée de validité en minutes, pour rester cohérent avec magicLink.ts. */
  validiteMinutes?: number;
  /**
   * Abonnement souscrit, quand ce message suit un PAIEMENT et non une simple
   * inscription.
   *
   * Sans lui, le client qui vient de payer recevait « votre compte est actif »
   * — vrai, mais muet sur ce qu'il a acheté et à quel prix. Un client qui ne
   * retrouve nulle part la trace de ce qu'il vient de payer écrit au support,
   * ou demande une opposition à sa banque.
   */
  abonnement?: {
    palier: string;
    montantCentimes: number;
    periode?: "mois" | "an";
    /** Fin des jours gratuits. `null` : le premier paiement a lieu à la souscription. */
    premierPrelevement?: Date | null;
  } | null;
}

export interface WelcomeEmail {
  subject: string;
  text: string;
  html: string;
}

/** Échappe le texte inséré dans le HTML : une marque d'agence vient de la base. */
function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function composeWelcomeEmail(data: WelcomeEmailData): WelcomeEmail {
  const marque = data.brandName?.trim() || "MapArtisans";
  const minutes = data.validiteMinutes ?? 15;
  const lien = data.magicLink;

  const abo = data.abonnement ?? null;
  /*
   * Le montant s'ecrit « 49.00 CHF / mois » et non « 4900 ».
   * `toFixed(2)` plutot qu'un formateur de locale : le rendu doit etre
   * identique quel que soit le fuseau du serveur qui envoie le message.
   */
  const prix = abo ? `${(abo.montantCentimes / 100).toFixed(2)} CHF / ${abo.periode ?? "mois"}` : null;

  const premier = abo?.premierPrelevement?.toLocaleDateString("fr-CH", {
    timeZone: "Europe/Zurich",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  // Un client en essai qui lirait « votre facture arrive » croirait avoir payé.
  const suite = premier
    ? `Rien n'est prélevé avant le ${premier}. Vous recevrez une facture à chaque paiement.`
    : "Votre facture vous parvient dans un message séparé.";

  const subject = abo
    ? `${marque} — votre abonnement ${abo.palier} est actif`
    : `${marque} — votre accès est prêt`;

  const text = [
    `Bienvenue sur ${marque}.`,
    "",
    ...(abo
      ? [
          `Votre abonnement ${abo.palier} est actif — ${prix}.`,
          suite,
          "",
        ]
      : []),
    "Votre compte est actif. Cliquez sur ce lien pour vous connecter,",
    "sans mot de passe à retenir :",
    "",
    lien,
    "",
    `Ce lien est valable ${minutes} minutes et ne fonctionne qu'une seule fois.`,
    "Passé ce délai, demandez-en un nouveau depuis la page de connexion.",
    "",
    "Une fois connecté, une seule étape reste : retrouver votre fiche Google",
    "par son nom et sa ville. Comptez une minute.",
    "",
    "Une question ? Répondez simplement à ce message, une personne vous lira.",
    "",
    "Si vous n'êtes pas à l'origine de cette demande, ignorez ce message :",
    "sans clic de votre part, rien ne se passe.",
    "",
    `— ${marque}`,
  ].join("\n");

  const html = [
    '<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.55;color:#141821;max-width:520px">',
    `<p>Bienvenue sur <strong>${esc(marque)}</strong>.</p>`,
    ...(abo
      ? [
          `<p>Votre abonnement <strong>${esc(abo.palier)}</strong> est actif — ${esc(prix!)}.<br>`,
          `<span style="font-size:13px;color:#4c5160">${esc(suite)}</span></p>`,
        ]
      : []),
    "<p>Votre compte est actif. Cliquez pour vous connecter, sans mot de passe à retenir :</p>",
    `<p><a href="${esc(lien)}" style="display:inline-block;background:#7c3aed;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600">Ouvrir mon tableau de bord</a></p>`,
    // Le lien en clair, pour le cas où la réécriture d'un client mail d'entreprise
    // casse le bouton. Voir la règle 3 en tête de fichier.
    `<p style="font-size:13px;color:#4c5160">Si le bouton ne fonctionne pas, copiez cette adresse :<br><span style="word-break:break-all">${esc(lien)}</span></p>`,
    `<p style="font-size:13px;color:#4c5160">Ce lien est valable ${minutes} minutes et ne fonctionne qu'une seule fois.</p>`,
    "<p>Une fois connecté, une seule étape reste : retrouver votre fiche Google par son nom et sa ville. Comptez une minute.</p>",
    // Repris d'une proposition de l'utilisateur : c'est la ligne qui coûte le
    // moins cher et rassure le plus. Elle suppose que l'adresse d'expédition
    // accepte les réponses — surtout pas un `no-reply@`, qui ferait mentir le
    // message dès le premier client qui essaie.
    "<p>Une question ? Répondez simplement à ce message, une personne vous lira.</p>",
    "<p style=\"font-size:13px;color:#4c5160\">Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : sans clic de votre part, rien ne se passe.</p>",
    `<p style="font-size:13px;color:#4c5160">— ${esc(marque)}</p>`,
    "</div>",
  ].join("\n");

  return { subject, text, html };
}
