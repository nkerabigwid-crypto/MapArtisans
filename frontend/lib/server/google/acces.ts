// PAS de `import "server-only"` : importé par workers/, hors du bundler Next.
import { decryptToken } from "@/lib/server/crypto";
import type { Repo } from "@/lib/server/repo";
import type { Fetch } from "./avis";
import { EchangeOAuthEchoue, lireConfig, rafraichirJeton } from "./oauth";

export interface AccesGoogle {
  jeton: string;
  compte: string;
  locationId: string;
}

/** Le jeton de Google dure une heure. On en redemande un un peu avant. */
const enMain = new Map<string, { jeton: string; cle: string; fin: number }>();

/**
 * Notre accès à la fiche du client, ou `null` s'il n'y en a pas (ou plus).
 *
 * Google peut nous le retirer sans prévenir : le client l'a coupé depuis son
 * compte, a changé de mot de passe, ou n'est plus gérant. On le note, et l'écran
 * lui propose de reconnecter. Toute autre erreur remonte : une panne de Google
 * ne doit pas passer pour un client parti.
 */
export async function ouvrirAcces(
  repo: Repo,
  profileId: string,
  deps: { fetchImpl?: Fetch; maintenant?: number } = {},
): Promise<AccesGoogle | null> {
  const c = await repo.getConnexionGoogle(profileId);
  if (!c?.compte || !c.refreshTokenEnc || c.coupeLe) return null;
  const lieu = { compte: c.compte, locationId: c.locationId };
  const maintenant = deps.maintenant ?? Date.now();

  const garde = enMain.get(profileId);
  if (garde && garde.cle === c.refreshTokenEnc && garde.fin > maintenant) {
    return { jeton: garde.jeton, ...lieu };
  }
  try {
    const j = await rafraichirJeton({
      config: lireConfig(),
      refreshToken: await decryptToken(c.refreshTokenEnc),
      fetchImpl: deps.fetchImpl,
    });
    enMain.set(profileId, {
      jeton: j.accessToken,
      cle: c.refreshTokenEnc,
      fin: maintenant + (j.expiresIn - 300) * 1000,
    });
    return { jeton: j.accessToken, ...lieu };
  } catch (erreur) {
    if (erreur instanceof EchangeOAuthEchoue && erreur.message.includes("invalid_grant")) {
      console.warn(`[google] accès retiré pour la fiche ${profileId}`);
      await repo.noterAccesCoupe(profileId);
      return null;
    }
    throw erreur;
  }
}

/** Rend son accès à Google. Le client peut aussi le faire depuis son compte. */
export async function rendreAcces(
  repo: Repo,
  profileId: string,
  deps: { fetchImpl?: Fetch } = {},
): Promise<void> {
  const c = await repo.getConnexionGoogle(profileId);
  if (c?.refreshTokenEnc) {
    try {
      await (deps.fetchImpl ?? globalThis.fetch)("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: await decryptToken(c.refreshTokenEnc) }).toString(),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (erreur) {
      // Notre copie est effacée juste après : plus personne ne peut s'en servir.
      console.error("[google] accès non rendu à Google :", erreur);
    }
  }
  enMain.delete(profileId);
  await repo.delierFicheGoogle(profileId);
}
