import { PLANS } from "@/lib/data";
import { adresse, type Langue } from "@/lib/langue";
import { SITE_URL } from "@/lib/site";
import { texteFormule } from "@/lib/textes/formules";

const TEXTES = {
  fr: {
    langue: "fr-CH",
    description:
      "Référencement local (SEO local) sur Google Maps pour tous les métiers locaux : demandes d'avis par " +
      "SMS aux clients servis, publications préparées chaque semaine, suivi de position " +
      "quartier par quartier.",
  },
  en: {
    langue: "en",
    description:
      "Local SEO on Google Maps for every local trade: review requests by text message to the " +
      "customers served, posts prepared every week, position tracked area by area.",
  },
};

/**
 * Données structurées de la page d'accueil.
 *
 * POURQUOI CE N'EST PAS DE LA DÉCORATION
 *
 * Un moteur — et desormais un modèle de langage — ne devine pas qu'une page
 * décrit un logiciel vendu par abonnement à trois tarifs. Le texte le dit à un
 * lecteur humain ; le balisage le dit à une machine, sans ambiguïté.
 *
 * La page /questions portait déjà un balisage FAQPage. C'est lui, et non la
 * prose, qui permet à un assistant de citer MapArtisans avec ses sources. La
 * page d'accueil n'avait pas d'équivalent : elle était lisible, mais muette.
 *
 * LES PRIX VIENNENT DU CATALOGUE
 *
 * `PLANS` est la source unique. Recopier 49 / 99 / 149 ici créerait un second
 * endroit à corriger le jour d'un changement de grille — et un écart entre le
 * prix affiché et le prix déclaré à Google est exactement le genre d'erreur
 * qu'aucun test ne rattrape et qu'un client remarque.
 */
export function donneesAccueil(langue: Langue) {
  const t = TEXTES[langue];
  const page = langue === "fr" ? SITE_URL : `${SITE_URL}${adresse("/", langue)}`;
  const editeur = {
    "@type": "Organization",
    "@id": `${SITE_URL}/#organisation`,
    name: "MapArtisans",
    url: SITE_URL,
    logo: `${SITE_URL}/icon.svg`,
    // La zone desservie, pas le siège : c'est elle qui compte pour une
    // recherche locale, et elle est plus large que Sion.
    areaServed: [
      { "@type": "AdministrativeArea", name: "Suisse romande" },
      { "@type": "Country", name: "Suisse" },
    ],
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      email: "contact@mapartisans.com",
      availableLanguage: ["fr"],
    },
  };

  return {
    "@context": "https://schema.org",
    "@graph": [
      editeur,
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#site`,
        url: SITE_URL,
        name: "MapArtisans",
        inLanguage: ["fr-CH", "en"],
        publisher: { "@id": `${SITE_URL}/#organisation` },
      },
      {
        /*
         * SoftwareApplication et non Product : c'est un service en ligne
         * accessible au navigateur, pas un bien expédié. La catégorie oriente
         * la façon dont Google présente le résultat.
         */
        "@type": "SoftwareApplication",
        "@id": `${SITE_URL}/#logiciel`,
        name: "MapArtisans",
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        inLanguage: t.langue,
        url: page,
        publisher: { "@id": `${SITE_URL}/#organisation` },
        description: t.description,
        offers: PLANS.map((p) => ({
          "@type": "Offer",
          name: texteFormule(p.id, langue).name,
          price: String(p.amount),
          priceCurrency: "CHF",
          // Sans cette unité, Google lit « 49 CHF » comme un achat unique.
          priceSpecification: {
            "@type": "UnitPriceSpecification",
            price: String(p.amount),
            priceCurrency: "CHF",
            billingIncrement: 1,
            unitCode: "MON",
          },
          url: langue === "fr" ? `${SITE_URL}/#tarifs` : `${page}#tarifs`,
          availability: "https://schema.org/InStock",
        })),
      },
    ],
  };
}
