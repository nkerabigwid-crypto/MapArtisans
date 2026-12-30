// PAS de `import "server-only"` : importé par workers/, hors du bundler Next.
import type { GoogleProfileRecord, Repo } from "@/lib/server/repo";
import { accesAutorise } from "@/lib/server/essai";
import {
  autoriserDemande,
  composeDemandeAvis,
  demandeFitsBudget,
  SEGMENTS_MAX_DEMANDE,
  type RefusDemande,
} from "./demandeAvis";
import { autoriserEnvoi, messageQuota } from "./quota";
import { assertAffordable, resolveSmsSender, type SmsSender } from "./twilio";

/**
 * Le chemin UNIQUE d'une demande d'avis, du contrôle à l'envoi.
 *
 * Il vivait dans la route du bouton. Le jour où l'envoi automatique est arrivé,
 * le recopier aurait donné deux jeux de règles : un STOP respecté d'un côté et
 * oublié de l'autre se découvre par une plainte.
 *
 * Aucun paramètre ne dit si le client était content, et il ne faut pas en
 * ajouter : Google interdit de solliciter sélectivement les avis positifs.
 */
export type RaisonRefus = RefusDemande | "plafond" | "acces-ferme" | "trop-long" | "envoi";

export interface Refus {
  ok: false;
  raison: RaisonRefus;
  message: string;
}

const MESSAGES: Record<Exclude<RaisonRefus, "plafond">, string> = {
  "numero-invalide": "Ce numéro ne semble pas valide. Format attendu : 079 123 45 67.",
  desabonne: "Ce client a demandé à ne plus recevoir de SMS.",
  "deja-sollicite": "Ce client a déjà reçu une demande il y a moins de trois mois.",
  "fiche-sans-place-id": "Retrouvez d'abord votre fiche Google pour pouvoir demander des avis.",
  "acces-ferme": "Votre essai ou votre abonnement est arrêté : les demandes d'avis sont suspendues.",
  "trop-long": "Message trop long.",
  envoi: "L'envoi a échoué. Réessayez dans un instant.",
};

function refus(raison: Exclude<RaisonRefus, "plafond">): Refus {
  return { ok: false, raison, message: MESSAGES[raison] };
}

/** Contrôle sans rien envoyer. Sert aussi AVANT de programmer un envoi. */
export async function controlerDemande(
  repo: Repo,
  fiche: GoogleProfileRecord,
  numero: string,
  maintenant = new Date(),
): Promise<{ ok: true; companyId: string | null } | Refus> {
  const entreprise = await repo.getCompanyForProfile(fiche.id);
  if (entreprise) {
    if (!accesAutorise(entreprise, maintenant).travailler) return refus("acces-ferme");
    // Le plafond passe avant tout le reste : c'est le seul coût variable non
    // borné du produit, et la facture Twilio n'arrive qu'après.
    const envoyes = await repo.compterSmsDuMois(entreprise.id);
    if (!autoriserEnvoi(entreprise.planId, envoyes, "demande-avis").ok) {
      return { ok: false, raison: "plafond", message: messageQuota(entreprise.planId) };
    }
  }
  const [desabonne, dernierEnvoi] = await Promise.all([
    repo.estDesabonne(numero),
    repo.dernierEnvoiAvis(fiche.id, numero),
  ]);
  const verdict = autoriserDemande(
    { clientPhone: numero, placeId: fiche.placeId, desabonne, dernierEnvoi },
    maintenant,
  );
  if (!verdict.ok) return refus(verdict.raison);
  return { ok: true, companyId: entreprise?.id ?? null };
}

/** Contrôle puis envoie. Ne lève pas : l'appelant décide quoi inscrire. */
export async function envoyerDemandeAvis(
  repo: Repo,
  fiche: GoogleProfileRecord,
  numero: string,
  deps: { sender?: SmsSender; maintenant?: Date } = {},
): Promise<{ ok: true } | (Refus & { detail?: string })> {
  const controle = await controlerDemande(repo, fiche, numero, deps.maintenant);
  if (!controle.ok) return controle;

  const message = composeDemandeAvis({ placeId: fiche.placeId!, businessName: fiche.businessName });
  // Un message devenu trop long doit échouer visiblement, pas partir en trois
  // segments facturés à chaque intervention.
  if (!demandeFitsBudget(message)) {
    console.error(`[avis] message au-delà du budget de segments pour ${fiche.id}`);
    return refus("trop-long");
  }
  assertAffordable(message, SEGMENTS_MAX_DEMANDE);

  try {
    await (deps.sender ?? resolveSmsSender()).send(numero, message);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error(`[avis] envoi échoué pour ${fiche.id} : ${detail}`);
    return { ...refus("envoi"), detail };
  }
  // Compté APRÈS l'envoi réussi : un échec Twilio n'est pas facturé.
  if (controle.companyId) {
    try {
      await repo.incrementerSmsDuMois(controle.companyId);
    } catch (err) {
      // Le SMS est parti : le déclarer en échec le ferait renvoyer.
      console.error(`[avis] comptage SMS échoué pour ${controle.companyId} :`, err);
    }
  }
  return { ok: true };
}
