/**
 * Identifiant provisoire d'une fiche rattachée SANS l'accès Google.
 *
 * `google_profiles.google_location_id` est obligatoire et unique : c'est
 * l'identifiant que l'API Business Profile donne à un établissement. Une fiche
 * retrouvée par son nom et sa ville n'en a pas encore.
 *
 * IL PORTE L'ENTREPRISE, JAMAIS LE PLACE ID
 *
 * Personne n'a prouvé ici qu'il possède la fiche : il a seulement tapé un nom.
 * Avec le place_id comme clé, un second compte qui taperait le même nom
 * reprendrait la ligne du premier — ses clients, ses rendez-vous, son
 * historique. Avec l'entreprise, chacun a la sienne et personne ne prend rien.
 */
const PREFIXE = "sans-acces:";

export function idSansAcces(companyId: string): string {
  return `${PREFIXE}${companyId}`;
}

export function estSansAcces(googleLocationId: string): boolean {
  return googleLocationId.startsWith(PREFIXE);
}
