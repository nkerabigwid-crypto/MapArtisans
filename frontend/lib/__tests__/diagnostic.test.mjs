/**
 * Le rapport de diagnostic : des défauts vrais, une solution, un délai honnête.
 *
 * Les chiffres du premier cas sont ceux de « ValTransfer Sion », lus chez Google
 * le 1er janvier 2027.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { pathToFileURL } from "node:url";

const ROOT = pathToFileURL(process.cwd() + "/").href;
register(
  "data:text/javascript," +
    encodeURIComponent(`
      const ROOT = ${JSON.stringify(ROOT)};
      export async function resolve(s, c, n) {
        if (s.startsWith("@/")) return n(new URL(s.slice(2) + ".ts", ROOT).href, c);
        return n(s, c);
      }
    `),
  pathToFileURL("./"),
);

const { etablirDiagnostic } = await import("../diagnostic.ts");
const { POINTS_COCHABLES } = await import("../programme.ts");
const { etablirOffre, avecAbonnement } = await import("../offre.ts");
const { THEMES, EN_CLAIR, themeDuDefaut } = await import("../diagnostic.ts");

const FICHE = {
  nom: "ValTransfer Sion", ouvert: true, note: 4.7, avis: 12, telephone: true, site: true,
  horaires: true, categorie: "Service de taxi", type: "taxi_service",
  types: ["taxi_service", "transportation_service", "service"], photos: 10, photosVous: 10,
};
const SITE = { ouvert: true, securise: true, memeTelephone: true };
const SUITE = {
  depuis: new Date("2027-01-01T16:29:00Z"), faites: {}, nousFaisons: false, enEssai: true,
  gestionnaire: false, publications: false, demandesSemaine: 0,
};
const VOISINS = [["Taxi valere", 2], ["Limouval", 64], ["Dean Taxi", 30], ["Taxi Sion", 574], ["Taxi Omar", 20]]
  .map(([nom, avis], i) => ({ placeId: `p${i}`, nom, avis, type: "taxi_service", categorie: "Service de taxi" }));

const suivi = (motCle, visibles, meilleure = 1) => ({
  motCle, releve: null, historique: [{ le: "2027-01-01T16:29:00Z", visibles, total: 9, meilleure }],
});
const diagnostiquer = (x = {}) =>
  etablirDiagnostic({
    fiche: { ...FICHE, ...x.fiche },
    concurrents: x.concurrents ?? VOISINS,
    suivi: x.suivi ?? [suivi("vtc sion", 9)],
    motsClesMax: x.max ?? 1,
    recherche: x.recherche === undefined
      ? { motCle: "taxi sion", mot: "taxi", position: 9, premier: "Taxi Sion" }
      : x.recherche,
    noms: {},
    site: x.site === undefined ? SITE : x.site,
    ia: x.ia === undefined ? "possible" : x.ia,
    compte: { planId: "basique", abonne: false, essaiFin: "2027-01-15T16:29:00Z", ...x.compte },
    entreprise: x.entreprise ?? "ValTransfer Sion",
    ville: "SION",
    surRecherche: "vtc sion",
    suite: { ...SUITE, ...x.suite },
    le: x.le ?? new Date("2027-01-01T19:00:00Z"),
  });
const ids = (d) => d.defauts.map((x) => x.id);
const controle = (d, id) => d.controles.find((c) => c.id === id);
const taches = (d) => d.programme.flatMap((e) => e.taches);
const tache = (d, id) => taches(d).find((t) => t.id === id);

describe("Diagnostic d'une fiche", () => {
  test("premier partout sur sa recherche, mais deux vrais défauts", () => {
    const d = diagnostiquer();
    assert.deepEqual(ids(d), ["avis", "recherche"]);
    const [avis, recherche] = d.defauts;
    assert.match(avis.titre, /trop peu d'avis : 12/);
    assert.match(avis.constat, /Trois concurrents en ont 30 ou plus/);
    assert.deepEqual(avis.comparaison.map((c) => [c.nom, c.avis]), [
      ["Taxi Sion", 574], ["Limouval", 64], ["Dean Taxi", 30], ["Vous", 12],
    ]);
    // 30 - 12 = 18 avis, à 2 par semaine.
    assert.match(avis.delai, /manque 18 avis pour arriver à 30 : 9 semaines avec 2 avis par semaine/);
    assert.match(recherche.titre, /« taxi sion » : vous êtes 9e/);
    assert.match(recherche.constat, /Le premier est Taxi Sion\./);
    assert.match(recherche.etapes[1], /« Service de taxi », est la bonne/);
    assert.deepEqual(d.controles.map((c) => [c.id, c.etat]), [
      ["ferme", "bon"], ["nom", "bon"], ["categorie", "bon"], ["telephone", "bon"], ["site", "bon"],
      ["horaires", "bon"], ["siteOuvre", "bon"], ["siteSecurise", "bon"], ["siteTelephone", "bon"],
      ["description", "a_verifier"], ["services", "a_verifier"],
      ["recherche", "probleme"], ["position:vtc sion", "bon"],
      ["avis", "probleme"], ["note", "bon"], ["photos", "bon"], ["pratique", "a_verifier"], ["fetes", "a_verifier"],
      ["ia", "a_verifier"],
    ]);
    assert.equal(controle(d, "position:vtc sion").constat, "Parmi les 3 premiers dans 9 secteurs sur 9");
  });

  test("chaque défaut dit la solution, les étapes et le délai", () => {
    const d = diagnostiquer({
      fiche: { ouvert: false, site: false, horaires: false, types: ["plumber"], note: 3.8, photos: 1, avis: 1 },
      concurrents: VOISINS.map((v) => ({ ...v, type: null })),
      suivi: [suivi("vtc sion", 1, 3)],
    });
    assert.deepEqual(ids(d), ["ferme", "infos", "avis", "recherche", "position:vtc sion", "note", "photos"]);
    for (const x of d.defauts) {
      assert.ok(x.titre && x.constat && x.solution && x.delai, x.id);
      assert.ok(x.etapes.length >= 3, x.id);
    }
    assert.match(d.defauts[1].titre, /il manque le site web et les horaires/);
    assert.match(d.defauts[5].titre, /3,8 sur 5/);
    assert.match(d.defauts[6].titre, /que 1 photo$/);
  });

  test("aucun délai ni aucune place promis pour le classement", () => {
    const d = diagnostiquer({ suivi: [suivi("vtc sion", 0, null)] });
    for (const x of d.defauts.filter((x) => /^(recherche|position)/.test(x.id))) {
      assert.match(x.delai, /Google ne donne aucun délai/);
    }
    assert.doesNotMatch(JSON.stringify(d), /garanti|vous serez|top 3/i);
  });

  test("on demande un avis à tous les clients, jamais aux seuls contents", () => {
    assert.match(diagnostiquer().defauts[0].solution, /content ou non/);
  });

  test("très loin des autres : un palier, pas un objectif décourageant", () => {
    const loin = VOISINS.map((v) => ({ ...v, avis: 300 }));
    assert.match(
      diagnostiquer({ concurrents: loin }).defauts[0].delai,
      /^Premier palier : 20 avis de plus, soit 10 semaines/,
    );
  });

  test("sans concurrent connu, l'objectif est de dix avis", () => {
    const d = diagnostiquer({ concurrents: [], fiche: { avis: 8 } });
    assert.match(d.defauts[0].delai, /manque 2 avis pour arriver à 10 : 1 semaine avec/);
    assert.equal(d.defauts[0].comparaison, undefined);
    assert.doesNotMatch(d.defauts[0].constat, /concurrents/);
    assert.deepEqual(ids(diagnostiquer({ concurrents: [] })), ["recherche"]);
  });

  test("le bouton « Suivre » dépend de la place qui reste dans la formule", () => {
    const bouton = (x) => diagnostiquer(x).defauts.find((y) => y.id === "recherche").action;
    assert.equal(bouton({}).remplace, "vtc sion");
    assert.equal(bouton({ max: 5 }).remplace, null);
    const cinq = ["a", "b", "c", "d", "e"].map((m) => suivi(m, 9));
    assert.equal(bouton({ max: 5, suivi: cinq }), undefined);
  });

  test("bien placé sur l'autre recherche : un point fort, pas un défaut", () => {
    const r = (position) => ({ motCle: "taxi sion", mot: "taxi", position, premier: null });
    assert.ok(controle(diagnostiquer({ recherche: r(1) }), "recherche").constat === "1re place à votre adresse");
    assert.match(
      diagnostiquer({ recherche: r(null) }).defauts[1].titre,
      /vous n'êtes pas dans les 10 premiers/,
    );
  });
});

describe("Ce que le scan contrôle en plus des avis", () => {
  test("catégorie : le problème n'existe que si deux des trois premiers en partagent une autre", () => {
    const vague = { categorie: "Services", type: "service", types: ["service"] };
    const d = diagnostiquer({ fiche: vague });
    const c = d.defauts.find((x) => x.id === "categorie");
    assert.match(c.titre, /« Services »/);
    assert.match(c.constat, /Sur « vtc sion », les premiers sont en « Service de taxi »/);
    // Une recherche qui n'est pas son métier : changer la recherche, pas le métier.
    assert.match(c.etapes.at(-1), /changez la recherche « vtc sion »/);

    const divers = VOISINS.map((v, i) => ({ ...v, type: `t${i}` }));
    assert.equal(controle(diagnostiquer({ fiche: vague, concurrents: divers }), "categorie").etat, "a_verifier");
    // La catégorie des premiers en second choix suffit.
    assert.ok(!ids(diagnostiquer({ fiche: { type: "chauffeur_service" } })).includes("categorie"));
  });

  test("nom : interdit avec un téléphone, à confirmer avec la ville", () => {
    const nom = (n, entreprise) => diagnostiquer({ fiche: { nom: n }, entreprise });
    for (const n of ["Taxi Sion 078 265 93 40", "valtransfer.ch", "Taxi | VTC | Aéroport"]) {
      assert.ok(ids(nom(n, "Valtransfer")).includes("nom"), n);
    }
    const ville = nom("ValTransfer Sion", "Valtransfer");
    assert.equal(controle(ville, "nom").etat, "a_verifier");
    assert.ok(tache(ville, "nom").cochable);
    assert.equal(controle(nom("Garage 2000", "Garage 2000"), "nom").etat, "bon");
  });

  test("horaires : jamais réclamés à un transporteur, Google le déconseille", () => {
    assert.equal(controle(diagnostiquer({ fiche: { horaires: false } }), "horaires").etat, "bon");
    assert.ok(ids(diagnostiquer({ fiche: { horaires: false, types: ["plumber"] } })).includes("infos"));
  });

  test("site : un site que nous n'avons pas pu ouvrir n'est pas déclaré en panne", () => {
    const d = diagnostiquer({ site: { ouvert: false, securise: false, memeTelephone: false } });
    assert.deepEqual(d.controles.filter((c) => c.id.startsWith("site")).map((c) => [c.id, c.etat]), [
      ["site", "bon"], ["siteOuvre", "a_verifier"],
    ]);
    assert.ok(!ids(d).some((x) => x.startsWith("site")));
    assert.deepEqual(
      ids(diagnostiquer({ site: { ouvert: true, securise: false, memeTelephone: false } })).slice(0, 2),
      ["siteSecurise", "siteTelephone"],
    );
    assert.equal(controle(diagnostiquer({ site: null }), "siteOuvre"), undefined);
  });

  test("dix photos, mais toutes de ses clients", () => {
    const d = diagnostiquer({ fiche: { photosVous: 0 } });
    assert.match(d.defauts.find((x) => x.id === "photos").titre, /Aucune photo de votre fiche ne vient de vous/);
  });
});

describe("Le programme", () => {
  test("quatre étapes datées, chaque problème y a sa tâche", () => {
    const d = diagnostiquer({
      fiche: { ouvert: false, nom: "Taxi | VTC", telephone: false, site: false, photos: 0, photosVous: 0 },
      site: null,
    });
    assert.deepEqual(d.programme.map((e) => [e.titre, e.quand]), [
      ["Corriger votre fiche", "Dès aujourd'hui, 1er janvier"],
      ["Compléter votre fiche", "Avant le 8 janvier"],
      ["Gagner des avis, semaine après semaine", "Chaque semaine, jusque vers le 5 mars"],
      ["Mesurer et ajuster", "Chaque semaine, puis bilan le 31 janvier"],
    ]);
    for (const id of ["ferme", "nom", "telephone", "site", "recherche", "photos", "avis"]) {
      const t = tache(d, id);
      assert.ok(t && t.etat !== "fait" && t.etapes.length >= 2, id);
    }
    const tous = taches(d).map((t) => t.id);
    assert.equal(new Set(tous).size, tous.length, "aucune tâche en double");
  });

  test("ce que Google montre ne se coche pas à la main", () => {
    const d = diagnostiquer({ fiche: { telephone: false } });
    assert.equal(tache(d, "telephone").cochable, false);
    assert.equal(tache(d, "site").etat, "fait");
    assert.deepEqual(taches(d).filter((t) => t.cochable).map((t) => t.id), ["description", "services", "pratique", "fetes"]);
    for (const t of taches(d).filter((x) => x.cochable)) assert.ok(POINTS_COCHABLES.has(t.id), t.id);
  });

  test("qui s'en charge dépend de la formule, et l'essai le dit", () => {
    assert.match(diagnostiquer().programme[0].but, /dès votre premier mois payé/);
    const paye = diagnostiquer({
      fiche: { telephone: false }, site: { ...SITE, memeTelephone: false },
      suite: { enEssai: false, nousFaisons: true, gestionnaire: true, publications: true },
    });
    for (const id of ["telephone", "description", "services", "reponses", "publier", "mesure"]) {
      assert.equal(tache(paye, id).qui, "nous", id);
    }
    // Ses photos et ses avis, personne ne peut les faire à sa place.
    for (const id of ["avis", "bilan"]) assert.equal(tache(paye, id).qui, "vous", id);
    const fini = diagnostiquer({ suite: { enEssai: false } });
    assert.doesNotMatch(fini.programme[0].but, /mois payé|formule/);
    assert.equal(tache(fini, "services").qui, "vous");
  });

  test("un programme ancien ne propose jamais une date passée", () => {
    const d = diagnostiquer({ le: new Date("2027-04-10T10:00:00Z") });
    assert.equal(d.programme[1].quand, "Cette semaine");
    assert.match(d.programme[3].quand, /bilan le 1er mai$/);
  });

  test("les demandes d'avis de la semaine sont comptées, sans reproche ni promesse", () => {
    assert.equal(tache(diagnostiquer({ suite: { demandesSemaine: 1 } }), "avis").preuve, "1 demande envoyée ces 7 derniers jours");
    assert.doesNotMatch(JSON.stringify(diagnostiquer().programme), /garanti|vous serez|top 3/i);
    assert.match(tache(diagnostiquer(), "avis").etapes[0], /contents ou non/);
  });
});

describe("Les quatre mots, et la raison de payer", () => {
  const offre = (x) => {
    const d = diagnostiquer(x);
    return etablirOffre(d, d.controles);
  };
  const ligne = (o, theme) => o.lignes.find((l) => l.theme === theme);

  test("chaque problème, chaque étape et l'offre portent ces mots", () => {
    assert.deepEqual([...THEMES], ["Référencement local", "SEO local", "Google Maps", "Visibilité IA"]);
    const d = diagnostiquer({ ia: { citations: 0, total: 3 } });
    assert.deepEqual([...new Set(d.controles.map((c) => c.theme))], [...THEMES]);
    assert.deepEqual(ids(d).map(themeDuDefaut), ["Google Maps", "SEO local", "Visibilité IA"]);
    assert.ok(d.programme.every((e) => THEMES.some((t) => e.mots.includes(t))));
    assert.deepEqual(offre().lignes.map((l) => l.theme), [...THEMES]);
    for (const t of THEMES) assert.ok(EN_CLAIR[t].length > 20, "un mot du métier est toujours expliqué");
  });

  test("ses chiffres, pas une liste de fonctions", () => {
    const o = offre({ ia: { citations: 1, total: 3 } });
    assert.equal(ligne(o, "Référencement local").aujourdhui, "2 points à corriger ou à vérifier");
    assert.equal(ligne(o, "SEO local").aujourdhui, "« taxi sion » : 9e place à votre adresse");
    assert.equal(ligne(o, "Google Maps").aujourdhui, "12 avis, trois concurrents en ont 30 ou plus");
    assert.equal(ligne(o, "Visibilité IA").aujourdhui, "Cité 1 fois sur 3");
  });

  test("la formule la plus chère n'est conseillée que pour une raison vraie", () => {
    assert.equal(offre().conseil.id, "essentiel");
    assert.match(offre().pourquoi, /« taxi sion » vous échappe/);
    assert.equal(offre({ recherche: null }).conseil.id, "basique");
    assert.equal(offre({ recherche: null, ia: { citations: 3, total: 3 } }).conseil.id, "basique");
    const ia = offre({ recherche: null, ia: { citations: 0, total: 3 } });
    assert.deepEqual([ia.conseil.id, /L'IA ne vous cite pas assez/.test(ia.pourquoi)], ["essentiel", true]);
  });

  test("un abonné ne revoit pas ce qu'il paie déjà", () => {
    const o = offre({ compte: { abonne: true } });
    assert.deepEqual(o.lignes.map((l) => [l.theme, l.plan]), [["SEO local", "essentiel"], ["Visibilité IA", "essentiel"]]);
    assert.deepEqual([o.conseil.amount, o.enPlus, offre().enPlus], [99, 50, 99], "il paie déjà 49 CHF");
    for (const planId of ["essentiel", "professionnel"]) assert.equal(offre({ compte: { abonne: true, planId } }), null);
  });

  test("l'IA : jamais citée, pas mesurable, pas encore mesurée", () => {
    const d = diagnostiquer({ ia: { citations: 0, total: 3 } });
    const x = d.defauts.find((y) => y.id === "ia");
    assert.equal(x.titre, "L'IA ne vous a jamais cité, sur 3 questions");
    assert.match(x.constat, /à Sion\. Sans lui donner votre nom/);
    assert.match(x.delai, /Aucun délai connu/);
    assert.equal(controle(diagnostiquer({ ia: null }), "ia"), undefined);
    assert.equal(tache(diagnostiquer({ ia: null }), "ia"), undefined);
    assert.equal(tache(diagnostiquer(), "ia").action.type, "ia");
    assert.equal(tache(diagnostiquer({ ia: "attendue" }), "ia").action, undefined);
    assert.ok(!POINTS_COCHABLES.has("ia"), "une mesure ne se coche pas à la main");
  });

  test("aucune promesse de classement ni de citation", () => {
    const tout = JSON.stringify([offre(), offre({ recherche: null }), ["avis", "ia", "recherche", "position:x", "infos"].map(avecAbonnement)]);
    assert.doesNotMatch(tout, /garanti|vous serez|premier rang|top 3|ChatGPT/i);
    assert.equal(avecAbonnement("siteTelephone"), null, "nous ne modifions pas le site du client");
    assert.equal(avecAbonnement("photos"), null);
  });
});
