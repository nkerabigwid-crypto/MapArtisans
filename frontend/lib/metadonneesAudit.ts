import type { Metadata } from "next";

/**
 * Ce que Google peut montrer de la page d'audit : le formulaire, jamais un résultat.
 *
 * Les deux vivent à la même adresse. Un résultat nomme une entreprise qui n'a
 * peut-être rien demandé : il reste hors de Google. Le formulaire, lui, est notre
 * meilleure porte d'entrée, et il était caché avec.
 */
export function metadonneesAudit(nom: string, ville: string): Metadata {
  if (nom && ville) {
    return {
      title: "Audit de visibilité — MapArtisans",
      robots: { index: false, follow: false },
      // Vide exprès : sinon l'adresse principale du site est héritée, et Google
      // reçoit deux consignes contraires.
      alternates: {},
    };
  }
  return {
    title: "Audit SEO local gratuit sur Google Maps — MapArtisans",
    description:
      "Votre position sur Google Maps, quartier par quartier, et ce que l'IA dit de vous. Gratuit, sans compte : donnez votre entreprise, votre ville et votre métier.",
    robots: { index: true, follow: true },
    // Sans elle, la page hérite de celle de l'accueil et se déclare comme sa copie.
    alternates: { canonical: "/audit" },
  };
}
