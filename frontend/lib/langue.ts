/** Le site public est en français à la racine, en anglais sous /en (Déo, 02.01.2027). */
export type Langue = "fr" | "en";

/** Les pages qui existent dans les deux langues. Ailleurs, pas de bouton « EN ». */
export type PageTraduite = "/" | "/audit";

export function adresse(page: PageTraduite, langue: Langue): string {
  if (langue === "fr") return page;
  return page === "/" ? "/en" : `/en${page}`;
}

/**
 * Ce que Google doit savoir de la page et de sa traduction.
 *
 * Chaque version désigne l'autre : sans cela, Google les prend pour deux pages
 * concurrentes et peut montrer l'anglaise à un client francophone.
 */
export function versions(page: PageTraduite, langue: Langue) {
  return {
    canonical: adresse(page, langue),
    languages: {
      fr: adresse(page, "fr"),
      en: adresse(page, "en"),
      "x-default": adresse(page, "fr"),
    },
  };
}
