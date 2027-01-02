/**
 * La version anglaise suit la version française.
 *
 * Une ligne ajoutée à une formule, ou un métier, sans son anglais : la page
 * anglaise vendrait autre chose que la française, et personne ne le verrait.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { pathToFileURL } from "node:url";

const racine = pathToFileURL(process.cwd() + "/").href;
register(
  "data:text/javascript," +
    encodeURIComponent(`
      export async function resolve(spec, ctx, next) {
        if (spec.startsWith("@/")) return next(new URL(spec.slice(2) + ".ts", ${JSON.stringify(racine)}).href, ctx);
        if (spec.startsWith(".") && !/\\.[cm]?[jt]s$/.test(spec)) {
          try { return await next(spec + ".ts", ctx); } catch {}
        }
        return next(spec, ctx);
      }
    `),
  pathToFileURL("./"),
);

const { PLANS } = await import("../data.ts");
const { texteFormule } = await import("../textes/formules.ts");
const { ordinal } = await import("../format.ts");
const { versions } = await import("../langue.ts");
const { TRADES } = await import("../trades.ts");
const { donneesAccueil } = await import("../donneesStructurees.ts");
const { conseillerFormule } = await import("../conseilFormule.ts");
const ia = await import("../server/tracking/visibiliteIa.ts");
const sitemap = (await import("../../app/sitemap.ts")).default;

const FRANCAIS = /[àâçéèêîôûœ«»]|\b(vous|votre|vos|nous|avec|chaque)\b/i;

function fauxRedis() {
  const m = new Map();
  return {
    async get(k) { return m.get(k) ?? null; },
    async set(k, v) { m.set(k, v); return "OK"; },
    async incr(k) { m.set(k, Number(m.get(k) ?? 0) + 1); return m.get(k); },
    async expire() { return 1; },
  };
}

describe("la page en anglais", () => {
  test("chaque formule promet autant de choses dans les deux langues", () => {
    for (const p of PLANS) {
      const fr = texteFormule(p.id, "fr");
      const en = texteFormule(p.id, "en");
      assert.equal(en.restantes.length, fr.restantes.length, p.id);
      assert.equal(en.aVenir.length, fr.aVenir.length, p.id);
      assert.doesNotMatch(JSON.stringify(en), FRANCAIS);
      // Les mots-clés sont une limite vendue : le chiffre doit être le même.
      const mots = (lignes) => lignes.join(" ").match(/(\d+) (?:mot-clé|mots-clés|keyword)/)?.[1];
      assert.equal(mots(en.restantes), mots(fr.restantes), p.id);
    }
  });

  test("chaque métier a son nom anglais", () => {
    for (const t of TRADES) assert.ok(t.anglais?.trim(), t.value);
  });

  test("les rangs s'écrivent 1st, 2nd, 3rd, 11th", () => {
    assert.deepEqual(
      [1, 2, 3, 4, 11, 12, 13, 21, null].map((n) => ordinal(n, "en")),
      ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "—"],
    );
    assert.equal(ordinal(1, "fr"), "1re");
  });

  test("les deux versions se désignent l'une l'autre", () => {
    for (const page of ["/", "/audit"]) {
      const fr = versions(page, "fr");
      const en = versions(page, "en");
      assert.deepEqual(fr.languages, en.languages);
      assert.equal(fr.canonical, fr.languages.fr);
      assert.equal(en.canonical, en.languages.en);
    }
    const adresses = sitemap().map((u) => new URL(u.url).pathname);
    for (const a of ["/", "/en", "/audit", "/en/audit"]) assert.ok(adresses.includes(a), a);
  });

  test("Google lit les mêmes prix dans les deux langues", () => {
    const prix = (l) =>
      donneesAccueil(l)["@graph"].find((g) => g.offers).offers.map((o) => o.price);
    assert.deepEqual(prix("en"), prix("fr"));
  });

  test("le conseil est le même dans les deux langues", () => {
    for (let v = 0; v <= 9; v++) {
      const en = conseillerFormule(v, 9, "en");
      assert.equal(en.id, conseillerFormule(v, 9).id);
      assert.doesNotMatch(en.pourquoi, FRANCAIS);
    }
  });
});

describe("l'audit en anglais et l'IA", () => {
  const demande = { placeId: "p1", metier: "plumber", ville: "Geneva", langue: "en" };
  const adresse = "Rue du Rhône 1, 1204 Genève, Suisse";

  test("un nom générique français reste générique, même cherché en anglais", async () => {
    const r = await ia.mesurerVisibiliteIa(
      { ...demande, nom: "Plombier Genève", adresse },
      { redis: fauxRedis(), poser: async () => assert.fail("aucune question payée") },
    );
    assert.deepEqual(r, { mesure: false, raison: "nom-generique" });
  });

  test("« Dupont Luzern » est reconnu sous « Dupont », même si la ville est écrite autrement", async () => {
    const r = await ia.mesurerVisibiliteIa(
      { ...demande, nom: "Dupont Luzern", ville: "Lucerne", adresse: "Seestrasse 2, 6003 Luzern, Suisse" },
      { redis: fauxRedis(), poser: async () => "I would call Dupont." },
    );
    assert.equal(r.citations, 3);
  });

  test("les questions partent en anglais, et ne se mélangent pas avec les françaises", async () => {
    const redis = fauxRedis();
    const questions = [];
    const poser = async (q) => { questions.push(q); return "nobody"; };
    const base = { ...demande, nom: "Dupont Sanitaire", adresse };
    await ia.mesurerVisibiliteIa(base, { redis, poser });
    assert.equal(questions.length, 3);
    for (const q of questions) assert.doesNotMatch(q, FRANCAIS);
    await ia.mesurerVisibiliteIa({ ...base, langue: "fr" }, { redis, poser });
    assert.equal(questions.length, 6);
    assert.match(questions[3], /Je cherche/);
  });
});
