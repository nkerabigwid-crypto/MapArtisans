import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { pathToFileURL } from "node:url";

const racine = pathToFileURL(process.cwd() + "/").href;
register(
  "data:text/javascript," +
    encodeURIComponent(`
      export async function resolve(spec, ctx, next) {
        if (spec.startsWith("@/")) return next(new URL(spec.slice(2) + ".ts", ${JSON.stringify(racine)}).href, ctx);
        return next(spec, ctx);
      }
    `),
  pathToFileURL("./"),
);
const { metadonneesAudit } = await import("../metadonneesAudit.ts");

for (const [langue, adresse] of [["fr", "/audit"], ["en", "/en/audit"]]) {
  test(`Google peut montrer le formulaire d'audit, sous sa propre adresse (${langue})`, () => {
    // Un nom sans ville affiche encore le formulaire, pas un résultat.
    for (const m of [metadonneesAudit("", "", langue), metadonneesAudit("Dupont", "", langue)]) {
      assert.equal(m.robots.index, true);
      assert.equal(m.alternates.canonical, adresse);
    }
  });

  test(`le résultat d'une entreprise n'apparaît jamais sur Google (${langue})`, () => {
    const m = metadonneesAudit("Dupont", "Sion", langue);
    assert.equal(m.robots.index, false);
    assert.equal(m.alternates.canonical, undefined);
    assert.doesNotMatch(JSON.stringify(m), /Dupont/);
  });
}
