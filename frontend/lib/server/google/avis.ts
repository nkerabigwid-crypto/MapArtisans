// PAS de `import "server-only"` : importé par workers/, hors du bundler Next.
import { RetryableError, withBackoff, type BackoffOptions } from "@/lib/server/resilience";
import type { ReviewRecord } from "@/lib/server/repo";
import { LectureGoogleEchouee } from "./etablissements";

/**
 * Les avis d'une fiche chez Google : les lire, et y répondre.
 *
 * Rien ici ne décide de répondre. Une réponse n'arrive à `repondreAvis` qu'après
 * le OK du client, bon avis comme mauvais : c'est la promesse faite aux clients,
 * et la règle de Google (« the user's prior specific and express consent »).
 */
const BASE = "https://mybusiness.googleapis.com/v4";

export type Fetch = typeof globalThis.fetch;
export interface DepsGoogle {
  fetchImpl?: Fetch;
  attente?: BackoffOptions;
}

/** Un appel à Google. Rejoué s'il est débordé, jamais s'il refuse. */
export async function appelerGoogle(
  url: string,
  jeton: string,
  init: RequestInit = {},
  deps: DepsGoogle = {},
): Promise<Record<string, unknown>> {
  return withBackoff(async () => {
    const r = await (deps.fetchImpl ?? globalThis.fetch)(url, {
      ...init,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${jeton}` },
      signal: AbortSignal.timeout(15_000),
    });
    const texte = await r.text();
    if (r.ok) return (texte ? JSON.parse(texte) : {}) as Record<string, unknown>;
    if ([429, 502, 503, 504].includes(r.status)) {
      const apres = Number(r.headers.get("retry-after"));
      throw new RetryableError(`Google a répondu ${r.status}`, r.status, apres ? apres * 1000 : undefined);
    }
    throw new LectureGoogleEchouee(r.status, texte.slice(0, 300));
  }, deps.attente ?? { maxAttempts: 3 });
}

/** Où en est une réponse chez Google, qui la relit avant de la montrer. */
export type EtatReponse = "en_ligne" | "en_examen" | "refusee";

export interface AvisGoogle {
  /** `accounts/…/locations/…/reviews/…` : c'est l'adresse où répondre. */
  nom: string;
  auteur: string | null;
  note: 1 | 2 | 3 | 4 | 5;
  texte: string | null;
  le: Date | null;
  reponse: { texte: string; etat: EtatReponse } | null;
}

const NOTES: Record<string, AvisGoogle["note"]> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

function etatReponse(brut: unknown): EtatReponse {
  if (brut === "PENDING") return "en_examen";
  return brut === "REJECTED" ? "refusee" : "en_ligne";
}

/**
 * Google colle sa traduction au texte du client. On ne garde que les mots du
 * client : la réponse s'écrit dans SA langue, pas dans celle de la traduction.
 */
export function texteOriginal(brut: string | undefined): string | null {
  const t = brut?.trim() ?? "";
  const original = t.match(/^\(Translated by Google\)[\s\S]*?\n\s*\(Original\)\s*\n?([\s\S]+)$/);
  return (original?.[1] ?? t.split(/\n\s*\(Translated by Google\)/)[0]).trim() || null;
}

interface AvisBrut {
  name?: string;
  reviewer?: { displayName?: string; isAnonymous?: boolean };
  starRating?: string;
  comment?: string;
  createTime?: string;
  reviewReply?: { comment?: string; reviewReplyState?: string };
}

export function normaliserAvis(b: AvisBrut): AvisGoogle | null {
  const note = NOTES[b.starRating ?? ""];
  if (!b.name || !note) return null;
  const le = b.createTime ? new Date(b.createTime) : null;
  return {
    nom: b.name,
    auteur: (b.reviewer?.isAnonymous ? null : b.reviewer?.displayName?.trim().slice(0, 255)) || null,
    note,
    texte: texteOriginal(b.comment),
    le: le && !Number.isNaN(le.getTime()) ? le : null,
    reponse: b.reviewReply?.comment
      ? { texte: b.reviewReply.comment, etat: etatReponse(b.reviewReply.reviewReplyState) }
      : null,
  };
}

/** 50 par page, le maximum de Google : 2000 avis, loin devant un artisan. */
const PAGES_MAX = 40;

/** Tous les avis. `complet` est faux s'il en restait : rien n'est alors effacé. */
export async function lireAvis(
  acces: { jeton: string; compte: string; locationId: string },
  deps: DepsGoogle = {},
): Promise<{ avis: AvisGoogle[]; complet: boolean }> {
  const avis = new Map<string, AvisGoogle>();
  let page: string | undefined;
  for (let n = 0; n < PAGES_MAX; n++) {
    const url = new URL(`${BASE}/${acces.compte}/${acces.locationId}/reviews`);
    url.searchParams.set("pageSize", "50");
    if (page) url.searchParams.set("pageToken", page);
    const r = await appelerGoogle(url.toString(), acces.jeton, {}, deps);
    for (const brut of Array.isArray(r.reviews) ? (r.reviews as AvisBrut[]) : []) {
      const a = normaliserAvis(brut);
      if (a) avis.set(a.nom, a);
    }
    page = typeof r.nextPageToken === "string" && r.nextPageToken ? r.nextPageToken : undefined;
    if (!page) return { avis: [...avis.values()], complet: true };
  }
  return { avis: [...avis.values()], complet: false };
}

/** Met la réponse en ligne. À n'appeler qu'avec le texte que le client a accepté. */
export async function repondreAvis(
  jeton: string,
  nomAvis: string,
  texte: string,
  deps: DepsGoogle = {},
): Promise<EtatReponse> {
  const r = await appelerGoogle(
    `${BASE}/${nomAvis}/reply`,
    jeton,
    { method: "PUT", body: JSON.stringify({ comment: texte }) },
    deps,
  );
  return etatReponse(r.reviewReplyState);
}

// --- Ce que la lecture change à ce que nous savions déjà.

export type ChampsAvis = Pick<
  ReviewRecord,
  | "googleReviewId" | "reviewerName" | "rating" | "comment" | "aiReplyDraft" | "replyText" | "status"
  | "demandeLe" | "accordLe" | "refusLe" | "avisLe" | "envoyeeLe" | "refuseeGoogleLe"
  | "disparuLe" | "disparuAnnonceLe"
>;

export interface Fusion {
  nouveaux: ChampsAvis[];
  /** Seulement ceux qui changent : un OK donné pendant la lecture n'est pas écrasé. */
  changes: (ChampsAvis & { id: string })[];
  /** Google ne les a plus : il les a retirés, ou leur auteur. Il ne dit pas lequel. */
  disparus: string[];
  /** Lus avec un autre compte Google : les mêmes reviennent sous d'autres noms. */
  perimes: string[];
}

/** Une lecture peut se tromper : on n'annonce qu'après un jour entier d'absence. */
const ABSENCE_MS = 24 * 3600 * 1000;

/** `luLe` : dernière lecture réussie. Sans elle, l'absence n'a pas été revue. */
export const disparitionConfirmee = (
  a: { disparuLe?: Date | null },
  luLe: Date | null | undefined,
): boolean => Boolean(a.disparuLe && luLe && luLe.getTime() - a.disparuLe.getTime() >= ABSENCE_MS);

/** Délai laissé à Google pour montrer une réponse qu'il vient de recevoir. */
const PROPAGATION_MS = 24 * 3600 * 1000;

function champs(a: AvisGoogle, avant: ReviewRecord | null, maintenant: Date): ChampsAvis {
  const memeAvis = !avant || (avant.rating === a.note && avant.comment === a.texte);
  const c: ChampsAvis = {
    googleReviewId: a.nom,
    reviewerName: a.auteur,
    rating: a.note,
    comment: a.texte,
    avisLe: a.le,
    status: "pending",
    replyText: null,
    // Le client a réécrit son avis : notre réponse, et le OK donné dessus,
    // parlaient d'autre chose. On repart de zéro.
    aiReplyDraft: memeAvis ? (avant?.aiReplyDraft ?? null) : null,
    demandeLe: memeAvis ? (avant?.demandeLe ?? null) : null,
    accordLe: memeAvis ? (avant?.accordLe ?? null) : null,
    refusLe: memeAvis ? (avant?.refusLe ?? null) : null,
    envoyeeLe: memeAvis ? (avant?.envoyeeLe ?? null) : null,
    refuseeGoogleLe: memeAvis ? (avant?.refuseeGoogleLe ?? null) : null,
    disparuLe: null,
    disparuAnnonceLe: null,
  };
  if (a.reponse?.etat === "en_ligne") {
    return { ...c, status: "approved", replyText: a.reponse.texte, refuseeGoogleLe: null };
  }
  if (a.reponse?.etat === "en_examen") {
    return {
      ...c,
      aiReplyDraft: a.reponse.texte,
      accordLe: c.accordLe ?? maintenant,
      envoyeeLe: c.envoyeeLe ?? maintenant,
      refusLe: null,
    };
  }
  if (a.reponse?.etat === "refusee") {
    return {
      ...c,
      aiReplyDraft: c.aiReplyDraft ?? a.reponse.texte,
      // Déjà demandée : sans quoi une nouvelle réponse s'écrirait à chaque refus.
      demandeLe: c.demandeLe ?? maintenant,
      accordLe: null,
      envoyeeLe: null,
      refuseeGoogleLe: c.refuseeGoogleLe ?? maintenant,
    };
  }
  const etaitEnLigne = avant?.status === "approved" || Boolean(c.envoyeeLe);
  if (!memeAvis || !etaitEnLigne) return c;
  if (c.envoyeeLe && maintenant.getTime() - c.envoyeeLe.getTime() < PROPAGATION_MS) {
    return { ...c, status: avant!.status, replyText: avant!.replyText };
  }
  // La réponse n'est plus chez Google : il l'a retirée. La republier irait
  // contre lui. Il peut toujours la redemander.
  return { ...c, accordLe: null, envoyeeLe: null, refusLe: maintenant };
}

const egal = (a: unknown, b: unknown) =>
  (a instanceof Date ? a.getTime() : (a ?? null)) === (b instanceof Date ? b.getTime() : (b ?? null));

/**
 * Compare les avis lus à ceux que nous avions.
 *
 * Un avis collé à la main avant la connexion est le même que celui de Google :
 * il le rejoint, avec sa réponse, au lieu d'apparaître deux fois.
 *
 * `connus` compte les disparus : un avis que Google remet retrouve sa réponse.
 * `lieu` est l'établissement lu (`accounts/…/locations/…`).
 */
export function fusionner(
  connus: ReviewRecord[],
  lus: AvisGoogle[],
  complet: boolean,
  lieu: string,
  maintenant = new Date(),
): Fusion {
  const parNom = new Map(connus.map((c) => [c.googleReviewId, c]));
  const saisis = connus.filter((c) => !deGoogle(c));
  const f: Fusion = { nouveaux: [], changes: [], disparus: [], perimes: [] };
  const vus = new Set<string>();

  for (const a of lus) {
    let avant = parNom.get(a.nom) ?? null;
    if (!avant) {
      const i = saisis.findIndex(
        (s) =>
          s.rating === a.note &&
          s.comment === a.texte &&
          (a.texte !== null || s.reviewerName === a.auteur),
      );
      if (i >= 0) avant = saisis.splice(i, 1)[0];
    }
    const c = champs(a, avant, maintenant);
    if (!avant) {
      f.nouveaux.push(c);
      continue;
    }
    vus.add(avant.id);
    if ((Object.keys(c) as (keyof ChampsAvis)[]).some((k) => !egal(c[k], avant[k]))) {
      f.changes.push({ ...c, id: avant.id });
    }
  }
  if (!complet) return f;
  for (const c of connus) {
    if (!deGoogle(c) || vus.has(c.id)) continue;
    if (!c.googleReviewId.startsWith(`${lieu}/`)) f.perimes.push(c.id);
    else if (!c.disparuLe) f.disparus.push(c.id);
  }
  return f;
}

/** Lu chez Google, et non collé à la main : on sait où publier la réponse. */
export const deGoogle = (a: { googleReviewId: string }) => a.googleReviewId.startsWith("accounts/");
