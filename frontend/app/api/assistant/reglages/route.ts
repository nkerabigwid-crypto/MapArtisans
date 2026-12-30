import { NextResponse, type NextRequest } from "next/server";
import { normaliserOrigine } from "@/lib/server/assistant/access";
import { accesProprietaire } from "@/lib/server/assistant/proprietaire";
import type { AssistantSettingsRecord, Repo } from "@/lib/server/repo";
import { SITE_URL } from "@/lib/site";

export const runtime = "nodejs";

/**
 * Réglages de l'assistant, côté artisan.
 *
 * C'EST ICI QUE LA CLÉ DE WIDGET SE LIT
 *
 * Elle est créée au rattachement de la fiche Google et n'est affichée qu'au
 * propriétaire. La clé est publique par destination — elle vivra dans le HTML
 * d'un site — mais la donner à un tiers reviendrait à lui laisser consommer le
 * budget OpenAI de l'artisan tant qu'il déclare la bonne origine.
 */

/** Au-delà, ce n'est plus un artisan qui déclare ses sites. */
const ORIGINES_MAX = 10;

/** Taille de la base de connaissances saisie par l'artisan. */
const FAQ_MAX = 4000;

async function etat(repo: Repo, r: AssistantSettingsRecord) {
  return {
    widgetKey: r.widgetKey,
    allowedOrigins: r.allowedOrigins,
    faqContext: r.faqContext,
    isActive: r.isActive,
    dailyMessageLimit: r.dailyMessageLimit,
    messagesAujourdhui: await repo.compterMessagesAssistant(r.googleProfileId),
    site: r.siteLuLe
      ? {
          url: r.siteUrl,
          pages: r.sitePages,
          caracteres: r.siteTexte?.length ?? 0,
          luLe: r.siteLuLe.toISOString(),
        }
      : null,
    faq: await repo.listerFaqAssistant(r.googleProfileId),
    lien: `${SITE_URL}/assistant/${r.widgetKey}`,
    script: `<script src="${SITE_URL}/assistant.js" data-cle="${r.widgetKey}" async></script>`,
  };
}

export async function GET(request: NextRequest) {
  const a = await accesProprietaire(request, request.nextUrl.searchParams.get("ficheId"));
  if ("erreur" in a) return a.erreur;
  return NextResponse.json(await etat(a.repo, a.reglages));
}

export async function PATCH(request: NextRequest) {
  const ctx = await accesProprietaire(request, request.nextUrl.searchParams.get("ficheId"));
  if ("erreur" in ctx) return ctx.erreur;
  const { repo } = ctx;

  let corps: { allowedOrigins?: unknown; faqContext?: unknown; isActive?: unknown };
  try {
    corps = (await request.json()) as typeof corps;
  } catch {
    return NextResponse.json({ error: "Requête illisible." }, { status: 400 });
  }

  const maj: {
    profileId: string;
    allowedOrigins?: string[];
    faqContext?: string | null;
    isActive?: boolean;
  } = { profileId: ctx.profileId };

  if (corps.allowedOrigins !== undefined) {
    if (!Array.isArray(corps.allowedOrigins)) {
      return NextResponse.json({ error: "Domaines invalides." }, { status: 400 });
    }
    if (corps.allowedOrigins.length > ORIGINES_MAX) {
      return NextResponse.json(
        { error: `Au maximum ${ORIGINES_MAX} domaines.` },
        { status: 400 },
      );
    }
    /*
     * Normalisées à l'écriture, comme à la lecture. Sans cela, un artisan qui
     * saisit « https://mon-site.ch/ » ne correspondrait jamais à l'en-tête
     * `Origin` envoyé par son propre site, et l'assistant refuserait tout sans
     * qu'il comprenne pourquoi.
     */
    const propres: string[] = [];
    for (const brut of corps.allowedOrigins) {
      if (typeof brut !== "string") continue;
      const hote = normaliserOrigine(brut) ?? normaliserOrigine(`https://${brut.trim()}`);
      if (!hote) {
        return NextResponse.json(
          { error: `Domaine illisible : ${String(brut).slice(0, 60)}` },
          { status: 400 },
        );
      }
      if (!propres.includes(hote)) propres.push(hote);
    }
    maj.allowedOrigins = propres;
  }

  if (corps.faqContext !== undefined) {
    if (corps.faqContext !== null && typeof corps.faqContext !== "string") {
      return NextResponse.json({ error: "Contexte invalide." }, { status: 400 });
    }
    maj.faqContext =
      typeof corps.faqContext === "string" ? corps.faqContext.slice(0, FAQ_MAX) : null;
  }

  if (corps.isActive !== undefined) {
    if (typeof corps.isActive !== "boolean") {
      return NextResponse.json({ error: "Activation invalide." }, { status: 400 });
    }
    // Aucun domaine n'est exigé : l'assistant a sa propre page chez nous, que
    // l'entreprise sans site partage par lien ou QR code.
    maj.isActive = corps.isActive;
  }

  await repo.majReglagesAssistant(maj);
  const apres = await repo.findAssistantSettingsForUser(ctx.userId, ctx.profileId);
  return NextResponse.json(await etat(repo, apres!));
}
