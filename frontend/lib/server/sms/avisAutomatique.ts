// PAS de `import "server-only"` : importé par workers/, hors du bundler Next.
import type { GoogleProfileRecord, Repo } from "@/lib/server/repo";
import { momentLocal } from "@/lib/server/queue/planification";
import { controlerDemande, envoyerDemandeAvis, type Refus } from "./envoiAvis";
import type { SmsSender } from "./twilio";

/**
 * Demande d'avis automatique aux clients qui viennent d'être servis.
 *
 * L'artisan dit QUI il a servi — en touchant « Client servi » dans son
 * agenda, ou en tapant ses clients du jour. Le reste part tout seul.
 *
 * C'est tout ou rien : l'interrupteur vaut pour la fiche entière. Un « ne pas
 * demander à celui-ci » serait le tri des mécontents que Google interdit.
 */

/** Deux heures : le client est rentré chez lui, et s'en souvient encore. */
export const DELAI_MS = 2 * 3600 * 1000;

/** Pas de SMS le soir, tôt le matin ni le dimanche. Heure suisse. */
export const HEURE_DEBUT = 9;
export const HEURE_FIN = 19;

/** Au-delà, ce n'est plus un client « qui vient d'être servi ». */
export const ANCIENNETE_MAX_JOURS = 30;

/** Clients ajoutés en une fois. Au-delà, c'est un fichier, pas une journée. */
export const CLIENTS_MAX = 20;

export function heureOuverte(quand: Date): boolean {
  const { jour, heure } = momentLocal(quand);
  return jour <= 6 && heure >= HEURE_DEBUT && heure < HEURE_FIN;
}

/** Premier moment autorisé, au plus tôt deux heures après le service. */
export function prochainEnvoi(depuis: Date): Date {
  let t = new Date(depuis.getTime() + DELAI_MS);
  // Pas de quinze minutes : samedi 19 h → lundi 9 h fait 152 tours, 300 suffisent.
  for (let i = 0; i < 300 && !heureOuverte(t); i++) {
    const quart = 15 * 60_000;
    t = new Date(Math.floor(t.getTime() / quart) * quart + quart);
  }
  return t;
}

export type ResultatProgrammation =
  | { ok: true; prevueLe: Date }
  | Refus
  | { ok: false; raison: "deja-prevue"; message: string };

export async function programmerApresService(
  repo: Repo,
  fiche: GoogleProfileRecord,
  client: { numero: string; nom: string | null },
  maintenant = new Date(),
): Promise<ResultatProgrammation> {
  // Contrôlé MAINTENANT aussi, pas seulement au départ : l'artisan est devant
  // l'écran et peut corriger un numéro. Dans deux heures, il ne le pourra plus.
  const controle = await controlerDemande(repo, fiche, client.numero, maintenant);
  if (!controle.ok) return controle;

  const prevueLe = prochainEnvoi(maintenant);
  const inscrite = await repo.programmerDemandeAvis({
    profileId: fiche.id,
    clientPhone: client.numero,
    clientName: client.nom,
    prevueLe,
  });
  if (!inscrite) {
    return {
      ok: false,
      raison: "deja-prevue",
      message: "Une demande est déjà prévue pour ce client.",
    };
  }
  return { ok: true, prevueLe };
}

/**
 * Envoie ce qui est dû. Appelée par le planificateur toutes les cinq minutes.
 *
 * Tous les contrôles sont REFAITS : en deux heures, le client a pu se
 * désabonner et l'abonnement s'arrêter.
 */
export async function envoyerAvisDus(
  repo: Repo,
  deps: { sender?: SmsSender; maintenant?: Date } = {},
): Promise<{ envoyes: number; ecartes: number }> {
  const maintenant = deps.maintenant ?? new Date();
  // Après une panne de nuit, ce qui était dû à 18 h ne doit pas partir à 3 h.
  if (!heureOuverte(maintenant)) return { envoyes: 0, ecartes: 0 };

  let envoyes = 0;
  let ecartes = 0;
  for (const d of await repo.prendreDemandesAvisDues(maintenant)) {
    const fiche = await repo.getProfileById(d.googleProfileId);
    const r = fiche
      ? await envoyerDemandeAvis(repo, fiche, d.clientPhone, { sender: deps.sender, maintenant })
      : ({ ok: false, raison: "envoi", message: "Fiche introuvable." } as const);
    if (r.ok) {
      envoyes += 1;
      await repo.conclureDemandeAvis(d.id, "sent");
    } else {
      ecartes += 1;
      // Un refus de règle n'est pas une panne : `skipped`, avec le motif que
      // l'artisan lira tel quel dans sa liste de clients.
      await repo.conclureDemandeAvis(d.id, r.raison === "envoi" ? "failed" : "skipped", r.message);
    }
  }
  return { envoyes, ecartes };
}
