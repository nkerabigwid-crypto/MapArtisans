import { PLANS, type Plan, type PlanId } from "@/lib/data";
import type { Controle, Diagnostic, Theme } from "@/lib/diagnostic";

/**
 * Pourquoi payer, à partir de CE QUE LE SCAN VIENT DE TROUVER.
 *
 * Déo, 1er janvier 2027 : « qu'est-ce qui motive le client à payer ? ». Une liste
 * de fonctions ne motive personne : il l'a déjà lue avant de s'inscrire. Ce qui
 * le décide, c'est son propre chiffre en face de ce que nous en faisons.
 *
 * Deux limites. Rien de promis sur le classement ni sur l'IA : seul Google et
 * l'IA décident. Et la formule conseillée n'est pas toujours la plus chère : voir
 * aussi conseilFormule.ts.
 */
export interface LigneOffre {
  theme: Theme;
  aujourdhui: string;
  nous: string;
  plan: PlanId;
}

export interface Offre {
  lignes: LigneOffre[];
  conseil: Plan;
  /** Ce qu'il paierait EN PLUS par mois : tout le prix, ou la différence avec sa formule. */
  enPlus: number;
  pourquoi: string;
}

/** `controles` : ceux de l'écran, cases cochées comprises. `null` : rien à proposer. */
export function etablirOffre(d: Diagnostic, controles: Controle[]): Offre | null {
  const { planId, abonne } = d.compte;
  if (abonne && planId !== "basique") return null;

  const du = (theme: Theme) => controles.filter((c) => c.theme === theme);
  const perdue = du("SEO local").find((c) => c.etat === "probleme");
  const place = perdue ?? du("SEO local")[0];
  const ia = du("Visibilité IA")[0];
  const reste = du("Référencement local").filter((c) => c.etat !== "bon").length;
  const { nombre, objectif, troisieme } = d.avis;

  const lignes: LigneOffre[] = [];
  if (!abonne) {
    lignes.push({
      theme: "Référencement local",
      aujourdhui:
        reste === 0 ? "Votre fiche est en ordre" : `${reste} point${reste > 1 ? "s" : ""} à corriger ou à vérifier`,
      nous: "Nous mettons votre fiche Google à jour à votre place, une fois au départ, dès votre premier mois payé.",
      plan: "basique",
    });
  }
  lignes.push({
    theme: "SEO local",
    aujourdhui: place ? `${place.nom} : ${minuscule(place.constat)}` : "Aucune recherche suivie",
    nous: abonne
      ? "Nous suivons 5 recherches au lieu d'une, chaque semaine, dans 9 secteurs."
      : "Nous mesurons votre place chaque semaine, dans 9 secteurs : 1 recherche avec Basique, 5 avec Essentiel.",
    plan: abonne ? "essentiel" : "basique",
  });
  if (!abonne) {
    lignes.push({
      theme: "Google Maps",
      aujourdhui:
        objectif === null
          ? `${nombre} avis : gardez le rythme`
          : troisieme >= objectif
            ? `${nombre} avis, trois concurrents en ont ${troisieme} ou plus`
            : `${nombre} avis, il en faut au moins ${objectif} pour rassurer`,
      nous: "La demande d'avis part par SMS après chaque client. Nous écrivons aussi vos réponses : vous dites OK, nous les publions.",
      plan: "basique",
    });
  }
  lignes.push({
    theme: "Visibilité IA",
    aujourdhui: ia && ia.etat !== "a_verifier" ? ia.constat : "Pas encore mesurée",
    nous: "Nous demandons chaque semaine à l'IA qui elle conseille dans votre ville, et vous voyez combien de fois c'est vous.",
    plan: "essentiel",
  });

  const recherchePerdue = perdue?.id === "recherche";
  const iaPerdue = ia?.etat === "probleme";
  const id: PlanId = abonne || recherchePerdue || iaPerdue ? "essentiel" : "basique";
  const prix = (p: string) => PLANS.find((x) => x.id === p)!.amount;
  return {
    lignes,
    conseil: PLANS.find((p) => p.id === id)!,
    enPlus: abonne ? prix(id) - prix(planId) : prix(id),
    pourquoi: recherchePerdue
      ? `${perdue.nom} vous échappe, et Basique ne suit qu'une seule recherche.`
      : iaPerdue
        ? "L'IA ne vous cite pas assez, et Basique ne le mesure pas."
        : id === "essentiel"
          ? "Cinq recherches suivies, et la Visibilité IA mesurée chaque semaine."
          : "Votre priorité, ce sont les avis et une fiche à jour. Basique suffit.",
  };
}

/** Sous un problème : ce que nous en faisons. `null` quand c'est au client seul d'agir. */
export function avecAbonnement(defaut: string): string | null {
  switch (defaut) {
    case "ferme":
    case "nom":
    case "categorie":
    case "infos":
      return "Nous le corrigeons à votre place, une fois au départ, dès votre premier mois payé.";
    case "avis":
      return "Vous notez le nom du client, la demande d'avis part toute seule par SMS.";
    case "note":
      return "Nous écrivons la réponse à chaque avis, vous dites OK, nous la publions.";
    case "recherche":
      return "Avec Essentiel, nous suivons cette recherche en plus de la vôtre, chaque semaine, dans 9 secteurs.";
    case "ia":
      return "Avec Essentiel, nous reposons ces questions chaque semaine et vous voyez si ça change.";
    default:
      return defaut.startsWith("position:")
        ? "Nous mesurons votre place chaque semaine, dans 9 secteurs. Vous voyez ce que vos efforts changent."
        : null;
  }
}

function minuscule(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1);
}
