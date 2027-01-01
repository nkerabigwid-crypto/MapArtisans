// PAS de `import "server-only"` : même raison que les autres modules de ce dossier.
import type { Concurrent, FichePublique, SiteLu } from "@/lib/diagnostic";
import { normaliserAdresseSite, telecharger, type Telecharger } from "@/lib/server/assistant/lireSite";
import { rayonMetres } from "./grille";
import { ConfigurationPlacesAbsente, detailErreur, type Transport } from "./places";

/**
 * Ce que Google montre à tout le monde, sans accord du propriétaire : la note,
 * le nombre d'avis, les horaires, les photos. Pour la fiche et ses voisines.
 *
 * LU À L'AFFICHAGE, JAMAIS ENREGISTRÉ. Les conditions de Google Maps Platform
 * interdisent de conserver ces données ; seul le place_id y échappe.
 *
 * CES APPELS SONT FACTURÉS, contrairement au relevé de position (tarifs Google
 * du 01.01.2027) : 20 USD les mille fiches, 35 USD les mille recherches, après
 * mille gratuites par mois. La route qui les déclenche a donc un plafond par jour.
 */
const RACINE = "https://places.googleapis.com/v1/places";

export interface DepsPlaces {
  cle?: string;
  transport?: Transport;
  lirePage?: Telecharger;
}

async function appeler(
  url: string,
  champs: string,
  deps: DepsPlaces,
  corps?: unknown,
): Promise<unknown> {
  const cle = deps.cle ?? process.env.GOOGLE_PLACES_API_KEY?.trim();
  if (!cle) throw new ConfigurationPlacesAbsente();
  const transport = deps.transport ?? (fetch as unknown as Transport);
  const reponse = await transport(url, {
    method: corps ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": cle,
      "X-Goog-FieldMask": champs,
    },
    ...(corps ? { body: JSON.stringify(corps) } : {}),
  });
  if (!reponse.ok) {
    throw new Error(`Places a refusé la requête (${reponse.status}) : ${await detailErreur(reponse)}`);
  }
  return reponse.json();
}

function urlFiche(placeId: string): string {
  return `${RACINE}/${encodeURIComponent(placeId)}?languageCode=fr`;
}

export async function lireFichePublique(
  placeId: string,
  deps: DepsPlaces = {},
): Promise<FichePublique & { adresseSite: string | null; numeros: string[] }> {
  const p = (await appeler(
    urlFiche(placeId),
    "displayName,businessStatus,rating,userRatingCount,websiteUri,nationalPhoneNumber,internationalPhoneNumber,regularOpeningHours.periods,primaryType,primaryTypeDisplayName,types,photos.authorAttributions",
    deps,
  )) as {
    displayName?: { text?: string };
    businessStatus?: string;
    rating?: number;
    userRatingCount?: number;
    websiteUri?: string;
    nationalPhoneNumber?: string;
    internationalPhoneNumber?: string;
    regularOpeningHours?: { periods?: unknown[] };
    primaryType?: string;
    primaryTypeDisplayName?: { text?: string };
    types?: string[];
    photos?: { authorAttributions?: { displayName?: string }[] }[];
  };
  const nom = p.displayName?.text ?? "";
  return {
    nom,
    // Absent le plus souvent quand tout va bien : seul un état « fermé » compte.
    ouvert: !p.businessStatus?.startsWith("CLOSED"),
    note: p.rating ?? null,
    avis: p.userRatingCount ?? 0,
    telephone: Boolean(p.nationalPhoneNumber),
    site: Boolean(p.websiteUri),
    horaires: Boolean(p.regularOpeningHours?.periods?.length),
    categorie: p.primaryTypeDisplayName?.text ?? null,
    type: p.primaryType ?? null,
    types: p.types ?? [],
    photos: p.photos?.length ?? 0,
    // Une photo ajoutée par l'entreprise porte le nom de la fiche.
    photosVous: (p.photos ?? []).filter((x) => x.authorAttributions?.some((a) => a.displayName === nom)).length,
    adresseSite: p.websiteUri ?? null,
    numeros: [p.nationalPhoneNumber, p.internationalPhoneNumber].flatMap((n) => {
      const chiffres = n?.replace(/\D/g, "") ?? "";
      return chiffres.length >= 8 ? [chiffres] : [];
    }),
  };
}

/** Les dix premières fiches sur cette recherche, vues depuis l'adresse du client. */
export async function lireConcurrents(
  input: { motCle: string; lat: number; lng: number; pays?: string; placeIdArtisan: string },
  deps: DepsPlaces = {},
): Promise<Concurrent[]> {
  const r = (await appeler(
    `${RACINE}:searchText`,
    "places.id,places.displayName,places.userRatingCount,places.primaryType,places.primaryTypeDisplayName",
    deps,
    {
      textQuery: input.motCle,
      // Même cercle que le relevé : on compare à ceux qu'il a classés.
      locationBias: {
        circle: {
          center: { latitude: input.lat, longitude: input.lng },
          radius: rayonMetres(),
        },
      },
      maxResultCount: 10,
      languageCode: "fr",
      regionCode: input.pays ?? "CH",
    },
  )) as {
    places?: {
      id?: string;
      displayName?: { text?: string };
      userRatingCount?: number;
      primaryType?: string;
      primaryTypeDisplayName?: { text?: string };
    }[];
  };

  return (r.places ?? []).flatMap((p) =>
    p.id && p.displayName?.text && p.id !== input.placeIdArtisan
      ? [
          {
            placeId: p.id,
            nom: p.displayName.text,
            avis: p.userRatingCount ?? 0,
            type: p.primaryType ?? null,
            categorie: p.primaryTypeDisplayName?.text ?? null,
          },
        ]
      : [],
  );
}

const SITE_ATTENTE_MS = 8_000;

/** Une page Facebook ou un annuaire n'est pas le site de l'entreprise. */
const PAS_UN_SITE = /(^|\.)(facebook|instagram|linkedin|tiktok|youtube|google|whatsapp|wa|local|search)\.(com|me|ch|fr)$/i;

/**
 * Ouvre la page indiquée sur la fiche. Le contrôle de l'adresse — jamais une
 * machine de notre réseau — est celui de `lireSite.ts`.
 */
export async function verifierSite(
  adresse: string | null,
  numeros: string[],
  lirePage: Telecharger = telecharger,
): Promise<SiteLu | null> {
  const url = adresse ? normaliserAdresseSite(adresse) : null;
  if (!url || PAS_UN_SITE.test(url.hostname)) return null;
  // Un site lent ne doit pas faire attendre tout le rapport.
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  const trop = new Promise<null>((fini) => {
    minuteur = setTimeout(fini, SITE_ATTENTE_MS, null);
  });
  const page = await Promise.race([lirePage(url).catch(() => null), trop]);
  clearTimeout(minuteur);
  if (!page) return { ouvert: false, securise: false, memeTelephone: false };
  // « 078 265 93 40 », « 078.265.93.40 » et « +41 (0)78… » sont le même numéro.
  const chiffres = page.html.replace(/&nbsp;|&#160;/g, " ").replace(/\(0\)/g, "").replace(/[\s.\-–/()\u00a0\u202f]/g, "");
  return {
    ouvert: true,
    securise: page.url.protocol === "https:",
    memeTelephone: numeros.some((n) => chiffres.includes(n)),
  };
}

export async function lireNom(placeId: string, deps: DepsPlaces = {}): Promise<string | null> {
  const p = (await appeler(urlFiche(placeId), "displayName", deps)) as {
    displayName?: { text?: string };
  };
  return p.displayName?.text ?? null;
}
