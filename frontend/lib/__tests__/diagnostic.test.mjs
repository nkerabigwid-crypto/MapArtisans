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

const FICHE = {
  nom: "ValTransfer Sion", ouvert: true, note: 4.7, avis: 12, telephone: true, site: true,
  horaires: true, categorie: "Service de taxi", photos: 10,
};
const VOISINS = [["Taxi valere", 2], ["Limouval", 64], ["Dean Taxi", 30], ["Taxi Sion", 574], ["Taxi Omar", 20]]
  .map(([nom, avis], i) => ({ placeId: `p${i}`, nom, avis }));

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
    le: new Date("2027-01-01T19:00:00Z"),
  });
const ids = (d) => d.defauts.map((x) => x.id);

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
    assert.deepEqual(d.bien, [
      "Fiche remplie : téléphone, site web et horaires",
      "« vtc sion » : parmi les 3 premiers dans les 9 secteurs",
      "Note de 4,7 sur 5",
      "10 photos ou plus",
    ]);
  });

  test("chaque défaut dit la solution, les étapes et le délai", () => {
    const d = diagnostiquer({
      fiche: { ouvert: false, site: false, horaires: false, note: 3.8, photos: 1, avis: 1 },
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
    assert.ok(diagnostiquer({ recherche: r(1) }).bien.includes("« taxi sion » : 1re place à votre adresse"));
    assert.match(
      diagnostiquer({ recherche: r(null) }).defauts[1].titre,
      /vous n'êtes pas dans les 10 premiers/,
    );
  });
});
