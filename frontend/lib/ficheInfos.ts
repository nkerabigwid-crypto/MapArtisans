/**
 * Ce que nous demandons au client pour préparer sa fiche Google.
 *
 * Une seule liste : le formulaire, le contrôle du serveur et notre console la
 * lisent tous les trois. Google exige ces informations ; aucune n'est secrète,
 * elles finiront sur la fiche publique.
 */
export const CHAMPS_FICHE = [
  { cle: "nom", label: "Nom de l'entreprise", aide: "Le même que sur votre enseigne, sans slogan.", max: 120, requis: true, long: false },
  { cle: "activite", label: "Activité principale", aide: "Une seule, la plus précise possible.", max: 120, requis: true, long: false },
  { cle: "adresse", label: "Adresse", aide: "Google la demande dans tous les cas. Elle reste cachée si vous allez chez vos clients.", max: 200, requis: true, long: false },
  { cle: "zone", label: "Communes où vous vous déplacez", aide: "Vide si vos clients viennent chez vous.", max: 400, requis: false, long: false },
  { cle: "horaires", label: "Horaires", aide: "Par exemple : lundi à vendredi, 8 h à 18 h.", max: 600, requis: true, long: true },
  { cle: "telephone", label: "Téléphone à afficher", aide: "", max: 40, requis: true, long: false },
  { cle: "site", label: "Site internet", aide: "Vide si vous n'en avez pas.", max: 200, requis: false, long: false },
  { cle: "services", label: "Vos services", aide: "Un par ligne.", max: 1500, requis: true, long: true },
  { cle: "description", label: "Ce qui vous distingue", aide: "Depuis quand, pour qui, votre façon de travailler.", max: 1500, requis: false, long: true },
] as const;

export type CleFiche = (typeof CHAMPS_FICHE)[number]["cle"];

export type InfosFiche = Record<CleFiche, string> & {
  /** Le client a déjà une fiche Google : à mettre à jour, pas à créer. */
  dejaFiche: boolean;
};

/** `infos` : nous attendons ses réponses. `en_cours` : à nous de jouer. */
export type EtapePreparation = "infos" | "en_cours" | "prete";
