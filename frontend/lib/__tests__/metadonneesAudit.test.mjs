import { test } from "node:test";
import assert from "node:assert/strict";
import { metadonneesAudit } from "../metadonneesAudit.ts";

test("Google peut montrer le formulaire d'audit, sous sa propre adresse", () => {
  // Un nom sans ville affiche encore le formulaire, pas un résultat.
  for (const m of [metadonneesAudit("", ""), metadonneesAudit("Dupont", "")]) {
    assert.equal(m.robots.index, true);
    assert.equal(m.alternates.canonical, "/audit");
  }
});

test("le résultat d'une entreprise n'apparaît jamais sur Google", () => {
  const m = metadonneesAudit("Dupont", "Sion");
  assert.equal(m.robots.index, false);
  assert.equal(m.alternates.canonical, undefined);
  assert.doesNotMatch(JSON.stringify(m), /Dupont/);
});
