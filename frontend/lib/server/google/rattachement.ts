// PAS de `import "server-only"` : voir queue/connection.ts.
import type { CompanyRecord, GoogleProfileRecord, Repo } from "@/lib/server/repo";
import { decryptToken, encryptToken } from "@/lib/server/crypto";
import { finEssai } from "@/lib/server/essai";
import { peutAjouterFiche, type PlanId } from "@/lib/data";
import { resolveTradeOrDefault } from "@/lib/trades";
import { resoudreEtablissement } from "@/lib/server/tracking/resoudre";
import { idSansAcces } from "./identifiant";

/**
 * Rattacher une fiche par son nom et sa ville, sans autorisation Google.
 *
 * CE QUE ÇA DÉBLOQUE
 *
 * Tout le tableau de bord attendait la connexion OAuth, donc l'accord de Google
 * à notre demande d'accès. Or le suivi de position, le QR code, les demandes
 * d'avis, l'agenda et les publications à relire n'ont besoin que d'une chose :
 * savoir de QUELLE fiche on parle. Places le dit.
 *
 * CE QUE ÇA NE DONNE PAS
 *
 * Ni la lecture des avis, ni la publication. Aucun jeton n'est enregistré : la
 * fiche reste « sans accès » jusqu'à la connexion, qui reprendra cette ligne.
 *
 * EN DEUX TEMPS, ET LE SECOND NE FAIT PAS CONFIANCE AU NAVIGATEUR
 *
 * On montre d'abord le nom et l'adresse trouvés, l'artisan confirme. La
 * proposition voyage chiffrée : le navigateur la rend sans pouvoir la lire ni la
 * changer, et la recherche — facturée — n'est pas refaite.
 */
const VALIDITE_MS = 30 * 60_000;

export interface Proposition {
  nom: string;
  adresse: string | null;
  jeton: string;
}

interface Scelle {
  companyId: string;
  placeId: string;
  nom: string;
  adresse: string | null;
  ville: string;
  latitude: number;
  longitude: number;
  expire: number;
}

export async function proposerFiche(
  entreprise: Pick<CompanyRecord, "id" | "country">,
  saisie: { nom: string; ville: string },
  deps: { resoudre?: typeof resoudreEtablissement } = {},
): Promise<Proposition> {
  const e = await (deps.resoudre ?? resoudreEtablissement)({ ...saisie, pays: entreprise.country });
  const scelle: Scelle = {
    companyId: entreprise.id,
    placeId: e.placeId,
    nom: e.nom,
    adresse: e.adresse,
    ville: saisie.ville.trim(),
    latitude: e.latitude,
    longitude: e.longitude,
    expire: Date.now() + VALIDITE_MS,
  };
  return { nom: e.nom, adresse: e.adresse, jeton: await encryptToken(JSON.stringify(scelle)) };
}

/** « plombier sion » : ce que tape un client, pas l'identifiant « institut_beaute ». */
export function motCleSuggere(tradeType: string, ville: string): string {
  const metier = resolveTradeOrDefault(tradeType);
  if (metier.value === "autre" || !ville.trim()) return "";
  return `${metier.court} ${ville.trim()}`.toLowerCase();
}

export class RattachementRefuse extends Error {}

export async function rattacherFiche(
  repo: Repo,
  entreprise: CompanyRecord,
  jeton: string,
  motCle: string,
): Promise<GoogleProfileRecord> {
  let s: Scelle;
  try {
    s = JSON.parse(await decryptToken(jeton)) as Scelle;
  } catch {
    throw new RattachementRefuse("Cette recherche n'est plus valable. Recommencez.");
  }
  if (s.companyId !== entreprise.id || s.expire < Date.now()) {
    throw new RattachementRefuse("Cette recherche a expiré. Recommencez.");
  }

  const fiches = await repo.countProfilesForUser(entreprise.userId);
  const place = peutAjouterFiche(entreprise.planId as PlanId, fiches);
  if (!place.ok) throw new RattachementRefuse(place.message);

  const fiche = await repo.upsertGoogleProfile({
    companyId: entreprise.id,
    googleLocationId: idSansAcces(entreprise.id),
    placeId: s.placeId,
    businessName: s.nom,
    address: s.adresse,
    city: s.ville,
    latitude: s.latitude,
    longitude: s.longitude,
    accessTokenEnc: null,
    refreshTokenEnc: null,
  });

  // Mêmes suites que le retour OAuth : réglages de l'assistant, premier
  // mot-clé, départ de l'essai. Le premier relevé suit dans les cinq minutes,
  // au prochain passage du planificateur.
  await repo.creerReglagesAssistant(fiche.id);
  if (motCle) await repo.creerMotCleSuivi(fiche.id, motCle);
  await repo.demarrerEssaiSiPremiereFiche(entreprise.id, finEssai());
  return fiche;
}
