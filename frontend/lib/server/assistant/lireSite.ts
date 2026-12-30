// PAS de `import "server-only"` : même raison que les autres modules de
// lib/server/ — voir la note détaillée dans ai/openai.ts.
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";

/**
 * Lit le texte public du site d'une entreprise.
 *
 * L'ADRESSE EST TAPÉE PAR L'UTILISATEUR : C'EST LE DANGER
 *
 * Notre serveur va chercher une page dont quelqu'un d'autre choisit l'adresse.
 * Sans garde, « http://127.0.0.1:6379 » ou une adresse du réseau interne lui
 * ferait lire nos propres services. La vérification porte sur l'adresse IP au
 * MOMENT de la connexion, pas sur le nom avant : un nom peut répondre une
 * adresse publique à la vérification, puis une adresse interne juste après.
 */

const PAGES_MAX = 8;
const OCTETS_MAX = 1_500_000;
const DELAI_MS = 8_000;
const REDIRECTIONS_MAX = 4;
/** Texte gardé au total. Au-delà, chaque question coûterait plus sans mieux répondre. */
export const TEXTE_SITE_MAX = 24_000;
const TEXTE_PAGE_MAX = 8_000;

const INTERDITES = new net.BlockList();
for (const [reseau, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) {
  INTERDITES.addSubnet(reseau, bits, "ipv4");
}

/** Une adresse joignable depuis Internet, et rien d'autre. */
export function adressePublique(ip: string): boolean {
  if (net.isIPv4(ip)) return !INTERDITES.check(ip, "ipv4");
  if (!net.isIPv6(ip)) return false;
  // Les adresses attribuées sur Internet commencent toutes par 2 ou 3. Le reste
  // — boucle locale, réseau privé, IPv4 déguisée en IPv6 — est refusé d'office,
  // comme les deux préfixes qui transportent une adresse IPv4 (6to4, Teredo).
  const debut = ip.toLowerCase();
  return /^[23][0-9a-f]{3}:/.test(debut) && !/^(2002|2001:0{0,4}):/.test(debut);
}

type Rappel = (
  err: NodeJS.ErrnoException | null,
  adresse: string | dns.LookupAddress[],
  famille?: number,
) => void;

function resolutionPublique(
  hote: string,
  options: dns.LookupOptions,
  rappel: Rappel,
): void {
  dns.lookup(hote, { family: options.family, all: true }, (err, adresses) => {
    if (err) return rappel(err, []);
    if (adresses.length === 0 || !adresses.every((a) => adressePublique(a.address))) {
      return rappel(new Error("adresse interne refusée"), []);
    }
    if (options.all) return rappel(null, adresses);
    rappel(null, adresses[0].address, adresses[0].family);
  });
}

/** Adresse utilisable, ou `null` si ce n'est pas un site public. */
export function normaliserAdresseSite(brut: string): URL | null {
  const s = brut.trim();
  if (!s || s.length > 300) return null;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.port || u.username || u.password) return null;
  const hote = u.hostname.replace(/^\[|\]$/g, "");
  // Une adresse IP tapée telle quelle ne passe pas par la résolution de nom,
  // donc pas par notre contrôle. Aucun commerce n'en a besoin.
  if (net.isIP(hote) || !hote.includes(".") || /\.(local|internal|localhost)$/i.test(hote)) {
    return null;
  }
  u.hash = "";
  return u;
}

export type Telecharger = (url: URL) => Promise<{ url: URL; html: string } | null>;

/** Télécharge une page HTML. `null` : illisible, trop lourde ou pas une page. */
export const telecharger: Telecharger = async (depart) => {
  let url = depart;
  for (let i = 0; i <= REDIRECTIONS_MAX; i++) {
    const r = await unePage(url);
    if (!r) return null;
    if ("html" in r) return { url, html: r.html };
    const suite = normaliserAdresseSite(r.vers);
    if (!suite) return null;
    url = suite;
  }
  return null;
};

function unePage(url: URL): Promise<{ html: string } | { vers: string } | null> {
  return new Promise((fini) => {
    const client = url.protocol === "https:" ? https : http;
    const req = client.get(
      url,
      {
        // Le contrôle vit ICI : c'est l'adresse réellement appelée.
        lookup: resolutionPublique as unknown as net.LookupFunction,
        signal: AbortSignal.timeout(DELAI_MS),
        headers: {
          "user-agent": "MapArtisans-Assistant/1.0 (+https://mapartisans.com)",
          accept: "text/html,application/xhtml+xml",
          "accept-encoding": "identity",
        },
      },
      (res) => {
        const code = res.statusCode ?? 0;
        const vers = res.headers.location;
        if (code >= 300 && code < 400 && vers) {
          res.resume();
          try {
            return fini({ vers: new URL(vers, url).href });
          } catch {
            return fini(null);
          }
        }
        if (code !== 200 || !/html/i.test(res.headers["content-type"] ?? "")) {
          res.resume();
          return fini(null);
        }
        const morceaux: Buffer[] = [];
        let taille = 0;
        res.on("data", (m: Buffer) => {
          taille += m.length;
          if (taille > OCTETS_MAX) return req.destroy(new Error("page trop lourde"));
          morceaux.push(m);
        });
        res.on("end", () => {
          const tout = Buffer.concat(morceaux);
          const jeu = /charset=["']?([\w-]+)/i.exec(
            `${res.headers["content-type"]} ${tout.subarray(0, 2000).toString("latin1")}`,
          )?.[1];
          fini({ html: tout.toString(/8859|1252/.test(jeu ?? "") ? "latin1" : "utf8") });
        });
        res.on("error", () => fini(null));
      },
    );
    req.on("error", () => fini(null));
  });
}

const ENTITES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", eacute: "é", egrave: "è",
  ecirc: "ê", euml: "ë", agrave: "à", acirc: "â", ccedil: "ç", ocirc: "ô", ouml: "ö",
  ugrave: "ù", ucirc: "û", uuml: "ü", icirc: "î", iuml: "ï", auml: "ä", rsquo: "’",
  lsquo: "‘", laquo: "«", raquo: "»", ndash: "–", mdash: "—", hellip: "…", euro: "€",
  Eacute: "É", Egrave: "È", Agrave: "À", Ccedil: "Ç", oelig: "œ", deg: "°",
};

function decoder(s: string): string {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|\w{2,8});/gi, (tout, e: string) => {
    if (e[0] !== "#") return ENTITES[e] ?? tout;
    const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n > 0 && n <= 0x10ffff && (n < 0xd800 || n > 0xdfff) ? String.fromCodePoint(n) : " ";
  });
}

/** Retire un élément et son contenu, sans expression régulière gourmande. */
function sansElement(html: string, balise: string): string {
  const bas = html.toLowerCase();
  let sortie = "";
  let i = 0;
  while (true) {
    const debut = bas.indexOf(`<${balise}`, i);
    if (debut === -1) return sortie + html.slice(i);
    const suite = bas[debut + balise.length + 1];
    if (suite && /[a-z0-9-]/.test(suite)) {
      sortie += html.slice(i, debut + balise.length + 1);
      i = debut + balise.length + 1;
      continue;
    }
    sortie += html.slice(i, debut) + " ";
    const fin = bas.indexOf(`</${balise}`, debut);
    if (fin === -1) return sortie;
    const ferme = bas.indexOf(">", fin);
    if (ferme === -1) return sortie;
    i = ferme + 1;
  }
}

/** Texte lisible d'une page, une idée par ligne. */
export function texteDePage(html: string): string {
  let h = html;
  for (const b of ["script", "style", "svg", "noscript", "template", "iframe"]) {
    h = sansElement(h, b);
  }
  const lignes = decoder(
    h
      .replace(/<!--[^]*?-->/g, " ")
      .replace(/<\/?(?:p|div|li|ul|ol|br|h[1-6]|tr|section|article|header|footer|title|td|dt|dd|summary|details|option|button|nav)\b[^<>]*>/gi, "\n")
      .replace(/<[^<>]*>/g, " "),
  )
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 1);
  const vues = new Set<string>();
  // Le menu et le pied de page reviennent sur chaque page : une ligne déjà vue
  // n'apprend rien de plus.
  return lignes.filter((l) => !vues.has(l) && vues.add(l)).join("\n");
}

/** Pages qui répondent aux questions des clients, les plus utiles d'abord. */
const UTILES =
  /faq|question|tarif|prix|price|horaire|contact|service|prestation|offre|menu|carte|chambre|zone|propos|about|livraison|paiement|condition/i;

function liensInternes(html: string, base: URL): URL[] {
  const vus = new Set([base.pathname]);
  const liens: { url: URL; utile: boolean }[] = [];
  for (const m of html.matchAll(/<a\b[^<>]*?\bhref\s*=\s*["']([^"'<>]{1,300})["']/gi)) {
    let u: URL;
    try {
      u = new URL(decoder(m[1]), base);
    } catch {
      continue;
    }
    if (u.hostname.replace(/^www\./, "") !== base.hostname.replace(/^www\./, "")) continue;
    if (!/^https?:$/.test(u.protocol)) continue;
    if (/\.(pdf|jpe?g|png|webp|gif|svg|zip|mp4|docx?|xlsx?|xml|css|js)$/i.test(u.pathname)) continue;
    u.hash = "";
    u.search = "";
    if (vus.has(u.pathname)) continue;
    vus.add(u.pathname);
    liens.push({ url: u, utile: UTILES.test(u.pathname) });
  }
  return liens.sort((a, b) => Number(b.utile) - Number(a.utile)).map((l) => l.url);
}

export interface SiteLu {
  url: string;
  hote: string;
  texte: string;
  pages: number;
}

/** Lit l'accueil et les pages les plus utiles. `null` : site injoignable. */
export async function lireSite(
  adresse: string,
  charger: Telecharger = telecharger,
): Promise<SiteLu | null> {
  const depart = normaliserAdresseSite(adresse);
  if (!depart) return null;
  const accueil = await charger(depart);
  if (!accueil) return null;

  const suite = liensInternes(accueil.html, accueil.url).slice(0, PAGES_MAX - 1);
  const autres = await Promise.all(suite.map((u) => charger(u).catch(() => null)));

  const vues = new Set<string>();
  let texte = "";
  let pages = 0;
  for (const page of [accueil, ...autres]) {
    if (!page) continue;
    const propre = texteDePage(page.html)
      .split("\n")
      .filter((l) => !vues.has(l) && vues.add(l))
      .join("\n")
      .slice(0, TEXTE_PAGE_MAX);
    if (!propre) continue;
    pages++;
    texte += `[Page ${page.url.pathname}]\n${propre}\n\n`;
    if (texte.length >= TEXTE_SITE_MAX) break;
  }
  return {
    url: accueil.url.href,
    hote: accueil.url.hostname,
    texte: texte.trim().slice(0, TEXTE_SITE_MAX),
    pages,
  };
}
