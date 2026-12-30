// PAS de `import "server-only"` : importé par workers/, hors du bundler Next.

/**
 * Numéros de téléphone, tels que les gens les tapent.
 *
 * Un artisan écrit « 079 123 45 67 », jamais « +41791234567 ». Refuser la
 * première forme reviendrait à lui faire recopier chaque numéro de son carnet.
 * L'indicatif vient du pays de son entreprise.
 */
const INDICATIF: Record<string, string> = {
  CH: "41",
  FR: "33",
  BE: "32",
  LU: "352",
  MC: "377",
  CA: "1",
};

/** Pays où le numéro national s'écrit avec un zéro que l'international retire. */
const ZERO_NATIONAL = new Set(["CH", "FR", "BE"]);

const E164 = /^\+[1-9]\d{6,14}$/;

/** Convertit une saisie en E.164, ou renvoie `null` si ce n'est pas un numéro. */
export function normaliserNumero(brut: string, pays = "CH"): string | null {
  const s = brut.replace(/\(0\)/g, "").replace(/[\s.\-()/]/g, "");
  if (s.startsWith("+")) return E164.test(s) ? s : null;
  if (!/^\d+$/.test(s)) return null;
  if (s.startsWith("00")) {
    const n = `+${s.slice(2)}`;
    return E164.test(n) ? n : null;
  }
  const indicatif = INDICATIF[pays] ?? INDICATIF.CH;
  if (ZERO_NATIONAL.has(pays) || !INDICATIF[pays]) {
    // Sans le zéro ni l'indicatif, impossible de savoir ce qui a été tapé :
    // deviner enverrait un SMS à un inconnu.
    if (!s.startsWith("0")) return null;
    const n = `+${indicatif}${s.slice(1)}`;
    return E164.test(n) && s.length >= 9 ? n : null;
  }
  const n = `+${indicatif}${s}`;
  return E164.test(n) && s.length >= 8 ? n : null;
}

export interface ClientSaisi {
  nom: string | null;
  /** E.164, ou `null` si la ligne ne contient pas de numéro lisible. */
  numero: string | null;
  /** La ligne telle que tapée, pour dire laquelle corriger. */
  ligne: string;
}

/**
 * Lit une liste « un client par ligne » : « Marie Dupont 079 123 45 67 ».
 *
 * Une seule zone de texte plutôt que deux champs et un bouton « Ajouter » :
 * l'artisan qui rentre le soir colle ses six clients d'un coup.
 */
export function lireClients(texte: string, pays = "CH"): ClientSaisi[] {
  return texte
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((ligne) => {
      const trouve = ligne.match(/(?:\+|00)?\d[\d\s.\-()/]{6,}\d/);
      const numero = trouve ? normaliserNumero(trouve[0], pays) : null;
      const nom = (trouve ? ligne.replace(trouve[0], " ") : ligne)
        .replace(/[,;:|\t]+/g, " ")
        .replace(/\s+/g, " ")
        .replace(/^[\s\-–]+|[\s\-–]+$/g, "")
        .slice(0, 120);
      return { nom: trouve && nom ? nom : null, numero, ligne: ligne.slice(0, 160) };
    });
}
