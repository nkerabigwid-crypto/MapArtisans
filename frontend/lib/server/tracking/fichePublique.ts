// PAS de `import "server-only"` : même raison que les autres modules de ce dossier.
import type { Concurrent, FichePublique } from "@/lib/diagnostic";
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
): Promise<FichePublique> {
  const p = (await appeler(
    urlFiche(placeId),
    "displayName,businessStatus,rating,userRatingCount,websiteUri,nationalPhoneNumber,regularOpeningHours.periods,primaryTypeDisplayName,photos.name",
    deps,
  )) as {
    displayName?: { text?: string };
    businessStatus?: string;
    rating?: number;
    userRatingCount?: number;
    websiteUri?: string;
    nationalPhoneNumber?: string;
    regularOpeningHours?: { periods?: unknown[] };
    primaryTypeDisplayName?: { text?: string };
    photos?: unknown[];
  };
  return {
    nom: p.displayName?.text ?? "",
    // Absent le plus souvent quand tout va bien : seul un état « fermé » compte.
    ouvert: !p.businessStatus?.startsWith("CLOSED"),
    note: p.rating ?? null,
    avis: p.userRatingCount ?? 0,
    telephone: Boolean(p.nationalPhoneNumber),
    site: Boolean(p.websiteUri),
    horaires: Boolean(p.regularOpeningHours?.periods?.length),
    categorie: p.primaryTypeDisplayName?.text ?? null,
    photos: p.photos?.length ?? 0,
  };
}

/** Les dix premières fiches sur cette recherche, vues depuis l'adresse du client. */
export async function lireConcurrents(
  input: { motCle: string; lat: number; lng: number; pays?: string; placeIdArtisan: string },
  deps: DepsPlaces = {},
): Promise<Concurrent[]> {
  const r = (await appeler(
    `${RACINE}:searchText`,
    "places.id,places.displayName,places.userRatingCount",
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
  )) as { places?: { id?: string; displayName?: { text?: string }; userRatingCount?: number }[] };

  return (r.places ?? []).flatMap((p) =>
    p.id && p.displayName?.text && p.id !== input.placeIdArtisan
      ? [{ placeId: p.id, nom: p.displayName.text, avis: p.userRatingCount ?? 0 }]
      : [],
  );
}

export async function lireNom(placeId: string, deps: DepsPlaces = {}): Promise<string | null> {
  const p = (await appeler(urlFiche(placeId), "displayName", deps)) as {
    displayName?: { text?: string };
  };
  return p.displayName?.text ?? null;
}
