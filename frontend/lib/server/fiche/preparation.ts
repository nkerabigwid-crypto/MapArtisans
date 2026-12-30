// PAS de `import "server-only"` : même raison que les autres modules de
// lib/server/ — voir la note détaillée dans ai/openai.ts.
import { CHAMPS_FICHE, type EtapePreparation, type InfosFiche } from "@/lib/ficheInfos";
import { jetonFiche } from "@/lib/server/avis/jeton";
import { resolveEmailSender, type EmailMessage, type EmailSender } from "@/lib/server/email/sender";
import type { PreparationFiche, Repo } from "@/lib/server/repo";
import { SITE_URL } from "@/lib/site";
import { composeEmailInfos, composeEmailPourNous, composeEmailPrete } from "./email";

/**
 * La fiche Google, préparée par nous dès le premier mois payé.
 *
 * Stripe annonce l'encaissement ; le reste part seul : l'e-mail au client avec
 * ses questions, le nôtre, et la ligne dans la console. Une personne garde le
 * dernier geste, remplir la fiche sur Google, qui n'ouvre pas encore son accès
 * aux programmes et contrôle lui-même chaque nouvelle fiche.
 */

export interface DepsPreparation {
  sender?: EmailSender;
}

export const lienInfos = (companyId: string) => `${SITE_URL}/fiche/${jetonFiche(companyId)}`;

export function etapePreparation(p: PreparationFiche): EtapePreparation {
  return p.preteLe ? "prete" : p.infos ? "en_cours" : "infos";
}

/** Un e-mail qui ne part pas se voit dans les journaux, sans arrêter la suite. */
async function envoyer(message: () => EmailMessage | null, deps: DepsPreparation): Promise<boolean> {
  try {
    const m = message();
    if (!m) return false;
    await (deps.sender ?? resolveEmailSender()).send(m);
    return true;
  } catch (erreur) {
    console.error("[fiche] e-mail non envoyé :", erreur);
    return false;
  }
}

async function emailDuClient(repo: Repo, userId: string): Promise<string | null> {
  return (await repo.findUserById(userId))?.email ?? null;
}

function pourNous(p: PreparationFiche, emailClient: string | null): EmailMessage | null {
  const to = process.env.FACTURATION_EMAIL?.trim();
  if (!to) {
    console.error("[fiche] FACTURATION_EMAIL absente : personne n'est prévenu, voir /admin/fiches.");
    return null;
  }
  return composeEmailPourNous({ ...p, to, emailClient: emailClient ?? "adresse inconnue" });
}

/**
 * Lance la préparation au premier encaissement.
 *
 * NE LÈVE JAMAIS : appelée depuis le webhook Stripe, où une exception ferait
 * croire à un paiement non traité. La ligne est écrite AVANT les e-mails : s'ils
 * ne partent pas, le client figure quand même dans la console.
 */
export async function lancerPreparation(
  repo: Repo,
  userId: string,
  deps: DepsPreparation = {},
): Promise<boolean> {
  try {
    const entreprise = await repo.findCompanyForUser(userId);
    if (!entreprise) {
      console.error(`[fiche] paiement sans entreprise pour ${userId}.`);
      return false;
    }
    if (!(await repo.ouvrirPreparationFiche(entreprise.id))) return false;
    const p = await repo.getPreparationFiche(entreprise.id);
    if (!p) return false;
    const email = await emailDuClient(repo, userId);
    await envoyer(() => email ? composeEmailInfos({ to: email, companyName: p.companyName, lien: lienInfos(p.companyId) }) : null, deps);
    await envoyer(() => pourNous(p, email), deps);
    return true;
  } catch (erreur) {
    console.error("[fiche] préparation non lancée :", erreur);
    return false;
  }
}

/** Les réponses du client, nettoyées. Une phrase d'erreur s'il manque quelque chose. */
export function lireInfosFiche(corps: Record<string, unknown> | null): InfosFiche | string {
  if (typeof corps?.dejaFiche !== "boolean") return "Dites-nous si vous avez déjà une fiche Google.";
  const infos = { dejaFiche: corps.dejaFiche } as InfosFiche;
  for (const c of CHAMPS_FICHE) {
    const brut = corps[c.cle];
    const valeur = typeof brut === "string" ? brut.trim().slice(0, c.max) : "";
    if (c.requis && !valeur) return `Il manque : ${c.label.toLowerCase()}.`;
    infos[c.cle] = valeur;
  }
  return infos;
}

export async function enregistrerInfos(
  repo: Repo,
  companyId: string,
  infos: InfosFiche,
  deps: DepsPreparation = {},
): Promise<boolean> {
  if (!(await repo.noterInfosFiche(companyId, infos))) return false;
  const p = await repo.getPreparationFiche(companyId);
  if (p) {
    const email = await emailDuClient(repo, p.userId);
    await envoyer(() => pourNous(p, email), deps);
  }
  return true;
}

/** Le client n'a pas répondu : le même lien, une seconde fois. */
export async function relancerInfos(
  repo: Repo,
  p: PreparationFiche,
  deps: DepsPreparation = {},
): Promise<boolean> {
  const to = await emailDuClient(repo, p.userId);
  return envoyer(
    () => to ? composeEmailInfos({ to, companyName: p.companyName, lien: lienInfos(p.companyId), relance: true }) : null,
    deps,
  );
}

/** La fiche est en ligne sur Google. `false` si l'e-mail au client n'est pas parti. */
export async function terminerPreparation(
  repo: Repo,
  p: PreparationFiche,
  deps: DepsPreparation = {},
): Promise<boolean> {
  // Un double clic ne doit pas envoyer deux fois « votre fiche est en ligne ».
  if (!(await repo.marquerFichePrete(p.companyId))) return true;
  const to = await emailDuClient(repo, p.userId);
  const rattachee = (await repo.listProfilesForUser(p.userId)).length > 0;
  return envoyer(
    () => (to ? composeEmailPrete({ to, companyName: p.companyName, rattachee }) : null),
    deps,
  );
}
