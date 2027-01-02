// PAS de `import "server-only"` : même raison que les autres modules de
// lib/server/ — voir la note détaillée dans queue/connection.ts.
import { getRedisConnection } from "@/lib/server/queue/connection";
import { permisAujourdhui } from "@/lib/server/quotaJour";
import type { Langue } from "@/lib/langue";
import { TRADES } from "@/lib/trades";

/**
 * « Et l'IA, parle-t-elle de vous ? »
 *
 * De plus en plus de gens demandent un artisan à une IA au lieu d'ouvrir Maps.
 * On lui pose trois fois la question d'un client et on regarde si l'entreprise
 * est citée.
 *
 * CE QU'ON NE MONTRE PAS
 *
 * Ni le texte de la réponse, ni les entreprises citées à la place : une page
 * publique n'a pas à désigner des concurrents, et rien ne garantit que ce que
 * l'IA dit d'eux est exact.
 *
 * CE QUE ÇA COÛTE
 *
 * Environ 0.036 USD par question (mesuré le 30.12.2026 sur 75 questions), donc
 * 0.11 USD par audit. La page est publique : le plafond du jour, tous visiteurs
 * confondus, est ce qui borne la facture.
 */
const MODELE = "gpt-6.1-terra";
const URL_API = "https://api.openai.com/v1/responses";
const DUREE_CACHE_S = 86_400;
const DELAI_MS = 60_000;

export interface ReponseIa {
  question: string;
  cite: boolean;
}

export type ResultatIa =
  | { mesure: true; reponses: ReponseIa[]; citations: number }
  | { mesure: false; raison: "plafond" | "nom-generique" | "indisponible" };

/** Lettres, chiffres, espaces, traits d'union : le reste n'a rien à faire dans un métier. */
export function nettoyerSaisie(brut: string): string {
  return brut
    .replace(/[^\p{L}\p{N}\s'’-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 50);
}

/** Trois formulations : une seule réponse d'IA varie trop pour vouloir dire quelque chose. */
export function questionsIa(metier: string, ville: string, langue: Langue = "fr"): string[] {
  const m = nettoyerSaisie(metier).toLowerCase();
  const v = nettoyerSaisie(ville);
  if (langue === "en") {
    return [
      `I'm looking for a professional in ${v}: ${m}. Who do you recommend?`,
      `I need this service quickly in ${v}: ${m}. Who should I call?`,
      `What are the best businesses in ${v} for: ${m}?`,
    ];
  }
  return [
    `Je cherche un professionnel à ${v} : ${m}. Qui me conseilles-tu ?`,
    `J'ai besoin rapidement de ce service à ${v} : ${m}. Qui appeler ?`,
    `Quelles sont les meilleures entreprises à ${v} pour : ${m} ?`,
  ];
}

function aplatir(texte: string): string {
  return texte
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const MOTS_VIDES = new Set(
  "sarl sa sas sasu eurl gmbh ag et de du des la le les l d a au aux en chez cie entreprise societe service services suisse valais geneve vaud".split(
    " ",
  ),
);

/**
 * Formes du nom à chercher dans une réponse.
 *
 * Vide quand le nom ne contient que le métier et la ville (« Taxi Sion ») : il
 * apparaîtrait dans n'importe quelle réponse, et on annoncerait une citation qui
 * n'en est pas une.
 */
export function formesDuNom(nom: string, metier: string, ville: string): string[] {
  const banals = new Set([...MOTS_VIDES, ...aplatir(`${metier} ${ville}`).split(" ")]);
  const distinctif = (s: string) =>
    s.split(" ").some((mot) => mot.length >= 3 && !banals.has(mot));
  const sansForme = (s: string) =>
    aplatir(s)
      .replace(/\b(sarl|sa|sas|sasu|eurl|gmbh|ag)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const entier = sansForme(nom);
  // Une fiche s'appelle « ValTransfer Sion », et l'IA répond « ValTransfer ».
  const mots = aplatir(ville).split(" ");
  const sansVille = entier.split(" ").filter((m) => !mots.includes(m)).join(" ");
  const formes = [entier, sansForme(nom.split(/[,|:(–—]| - /)[0]), sansVille];
  return [...new Set(formes)].filter((f) => f.length >= 4 && distinctif(f));
}

/**
 * Le métier et la ville dans les DEUX langues, pour un audit demandé en anglais.
 *
 * « plumber » et « Geneva » ne reconnaissent pas « Plombier Genève » : ce nom
 * générique passerait pour un vrai nom, et une entreprise « Dupont Genève » ne
 * serait jamais reconnue sous « Dupont » seul. La ville vient de l'adresse Google.
 */
export function enDeuxLangues(
  metier: string,
  ville: string,
  adresse: string | null,
): { metier: string; ville: string } {
  const commune = adresse?.match(/\b\d{4,5}\s+([^,\d]+)/)?.[1] ?? "";
  return {
    metier: [metier, ...TRADES.map((t) => `${t.label} ${t.court} ${t.anglais}`)].join(" "),
    ville: `${ville} ${commune}`,
  };
}

export function estCite(texte: string, formes: string[]): boolean {
  const t = ` ${aplatir(texte)} `;
  // Collé aussi : « ValTransfer » s'écrit « Val Transfer » une fois sur deux.
  const colle = t.replace(/ /g, "");
  return formes.some(
    (f) => t.includes(` ${f} `) || (f.length >= 8 && colle.includes(f.replace(/ /g, ""))),
  );
}

interface MorceauReponse {
  type: string;
  content?: { type: string; text?: string }[];
}

export type PoserQuestion = (question: string, ville: string, pays: string) => Promise<string>;

const poserOpenAi: PoserQuestion = async (question, ville, pays) => {
  const cle = process.env.OPENAI_API_KEY;
  if (!cle) throw new Error("OPENAI_API_KEY absente");
  const r = await fetch(URL_API, {
    method: "POST",
    signal: AbortSignal.timeout(DELAI_MS),
    headers: { "content-type": "application/json", authorization: `Bearer ${cle}` },
    body: JSON.stringify({
      model: MODELE,
      store: false,
      input: question,
      max_output_tokens: 3000,
      max_tool_calls: 2,
      // Sans recherche, l'IA répondrait de mémoire : ce n'est pas ce que voit
      // quelqu'un qui pose la question aujourd'hui.
      tool_choice: "required",
      tools: [
        {
          type: "web_search",
          search_context_size: "low",
          user_location: {
            type: "approximate",
            country: pays,
            city: ville,
            timezone: "Europe/Zurich",
          },
        },
      ],
    }),
  });
  // Le corps de l'erreur n'est pas journalisé : OpenAI y recopie parfois un
  // morceau de la clé.
  if (!r.ok) throw new Error(`OpenAI ${r.status}`);
  const j = (await r.json()) as { output?: MorceauReponse[] };
  const texte = (j.output ?? [])
    .filter((o) => o.type === "message")
    .flatMap((o) => o.content ?? [])
    .filter((c) => c.type === "output_text")
    .map((c) => c.text ?? "")
    .join("\n");
  if (!texte) throw new Error("OpenAI : réponse vide");
  return texte;
};

/**
 * Pose les trois questions et dit, pour chacune, si l'entreprise est citée.
 *
 * Les trois ou rien : « citée 0 fois sur 1 » passerait pour un vrai résultat.
 */
export async function interrogerIa(
  demande: { metier: string; ville: string; pays?: string; formes: string[]; langue?: Langue },
  poser: PoserQuestion = poserOpenAi,
): Promise<ReponseIa[]> {
  const ville = nettoyerSaisie(demande.ville);
  return Promise.all(
    questionsIa(demande.metier, demande.ville, demande.langue).map(async (question) => ({
      question,
      cite: estCite(await poser(question, ville, demande.pays ?? "CH"), demande.formes),
    })),
  );
}

function plafondDuJour(): number {
  const n = Number(process.env.AUDIT_IA_PLAFOND_JOUR ?? 30);
  return Number.isFinite(n) && n >= 0 ? n : 30;
}

export async function mesurerVisibiliteIa(
  demande: {
    placeId: string;
    nom: string;
    metier: string;
    ville: string;
    adresse?: string | null;
    langue?: Langue;
  },
  deps: {
    redis?: Pick<ReturnType<typeof getRedisConnection>, "get" | "set" | "incr" | "expire">;
    poser?: PoserQuestion;
  } = {},
): Promise<ResultatIa> {
  const anglais = demande.langue === "en";
  const mots = anglais
    ? enDeuxLangues(demande.metier, demande.ville, demande.adresse ?? null)
    : demande;
  const formes = formesDuNom(demande.nom, mots.metier, mots.ville);
  if (formes.length === 0) return { mesure: false, raison: "nom-generique" };

  try {
    const redis = deps.redis ?? getRedisConnection();
    const cle = `audit:ia:${demande.placeId}|${aplatir(demande.metier)}|${aplatir(demande.ville)}${anglais ? "|en" : ""}`;
    const enCache = await redis.get(cle);
    if (enCache) return JSON.parse(enCache) as ResultatIa;

    if (!(await permisAujourdhui("audit-ia", plafondDuJour(), redis))) {
      return { mesure: false, raison: "plafond" };
    }

    const reponses = await interrogerIa({ ...demande, formes }, deps.poser);
    const resultat: ResultatIa = {
      mesure: true,
      reponses,
      citations: reponses.filter((r) => r.cite).length,
    };
    await redis.set(cle, JSON.stringify(resultat), "EX", DUREE_CACHE_S);
    return resultat;
  } catch (erreur) {
    console.error("[audit] questions à l'IA en échec :", erreur);
    return { mesure: false, raison: "indisponible" };
  }
}
