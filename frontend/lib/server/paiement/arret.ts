// PAS de `import "server-only"` : importé par workers/, hors du bundler Next.
import {
  composeArret,
  composeArretPourNous,
  composePaiementRefuse,
} from "@/lib/server/email/arret";
import { notreAdresse, resolveEmailSender, type EmailMessage } from "@/lib/server/email/sender";
import type { CompanyRecord, Repo } from "@/lib/server/repo";

/**
 * Déo, 30.12.2026 : « le non-paiement implique l'arrêt de nos services ».
 *
 * L'arrêt lui-même n'est pas ici : `accesAutorise` ferme l'accès à l'échéance,
 * partout, sans qu'aucun programme ait à passer. Ce module prévient — le client,
 * et nous, parce que le travail fait à la main ne s'arrête pas tout seul.
 */

/** Ne lève jamais : un e-mail non parti ne doit ni rejouer un paiement, ni bloquer les autres. */
async function envoyer(message: EmailMessage | null): Promise<void> {
  if (!message) return;
  try {
    await resolveEmailSender().send(message);
  } catch (erreur) {
    console.error("[arret] e-mail non envoyé :", erreur);
  }
}

export async function prevenirPaiementRefuse(
  repo: Repo,
  userId: string,
  lienPaiement: string | null,
): Promise<void> {
  const [client, entreprise] = await Promise.all([
    repo.findUserById(userId),
    repo.findCompanyForUser(userId),
  ]);
  if (!client || !entreprise?.gracePeriodEndsAt) return;
  await envoyer(
    composePaiementRefuse({
      to: client.email,
      companyName: entreprise.companyName,
      arretLe: entreprise.gracePeriodEndsAt,
      lienPaiement,
    }),
  );
}

/** Une seule fois par arrêt : un impayé que Stripe finit par résilier a déjà été prévenu. */
export async function signalerArret(
  repo: Repo,
  entreprise: CompanyRecord,
  evenement: "impaye" | "resilie",
): Promise<boolean> {
  if (!(await repo.marquerArretSignale(entreprise.id))) return false;
  const { companyName } = entreprise;
  const client = (await repo.findUserById(entreprise.userId))?.email ?? null;
  await envoyer(
    client ? composeArret({ to: client, companyName, impaye: evenement === "impaye" }) : null,
  );
  await prevenirNous(companyName, client, evenement);
  return true;
}

/** Il a payé après un arrêt : le travail à la main reprend. */
export async function signalerReprise(repo: Repo, avant: CompanyRecord): Promise<void> {
  if (!avant.arretSignaleLe) return;
  const client = (await repo.findUserById(avant.userId))?.email ?? null;
  await prevenirNous(avant.companyName, client, "reprise");
}

async function prevenirNous(
  companyName: string,
  client: string | null,
  evenement: "impaye" | "resilie" | "reprise",
): Promise<void> {
  const to = notreAdresse();
  if (!to) {
    console.error(`[arret] ${evenement} : aucune adresse pour nous prévenir, voir /admin/fiches.`);
    return;
  }
  await envoyer(
    composeArretPourNous({
      to,
      companyName,
      emailClient: client ?? "adresse inconnue",
      evenement,
    }),
  );
}

/** Passage du planificateur : annonce les impayés arrivés à échéance. */
export async function annoncerArrets(repo: Repo, maintenant = new Date()): Promise<number> {
  let n = 0;
  for (const e of await repo.listerArretsASignaler(maintenant)) {
    if (await signalerArret(repo, e, "impaye")) n++;
  }
  return n;
}
