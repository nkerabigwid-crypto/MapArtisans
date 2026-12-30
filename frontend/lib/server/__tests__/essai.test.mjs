/**
 * Essai gratuit.
 *
 * Le site annonçait « essai gratuit de 7 jours, sans carte bancaire » et rien
 * ne l'implémentait : ni date de fin, ni accès accordé, ni coupure. Ces tests
 * portent surtout sur la COUPURE — c'est elle qui coûte de l'argent quand elle
 * manque, chaque avis traité étant un appel OpenAI facturé et chaque rapport un
 * SMS payé.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  accesAutorise,
  finEssai,
  joursRestants,
  messageBlocage,
  DUREE_ESSAI_JOURS,
} from "../essai.ts";

const JOUR = 24 * 3600 * 1000;
const T0 = new Date("2026-09-01T10:00:00Z");

describe("Durée", () => {
  test("quatorze jours : deux rapports hebdomadaires, pas un", () => {
    // Un seul rapport est une photo de la position. Deux font apparaître un
    // MOUVEMENT — et c'est le mouvement qu'on vend.
    assert.equal(DUREE_ESSAI_JOURS, 14);
    assert.ok(DUREE_ESSAI_JOURS >= 14, "en dessous, un seul rapport arrive");
  });

  test("la fin d'essai tombe quatorze jours plus tard", () => {
    assert.equal(finEssai(T0).getTime(), T0.getTime() + 14 * JOUR);
  });
});

describe("Jours restants", () => {
  test("arrondit au SUPÉRIEUR", () => {
    // Deux heures restantes affichent « 1 jour » : annoncer zéro à quelqu'un
    // qui a encore accès le pousse à croire que le produit s'est déjà coupé.
    const fin = new Date(T0.getTime() + 2 * 3600 * 1000);
    assert.equal(joursRestants(fin, T0), 1);
  });

  test("zéro une fois la date passée", () => {
    assert.equal(joursRestants(new Date(T0.getTime() - JOUR), T0), 0);
  });

  test("null hors essai", () => {
    assert.equal(joursRestants(null, T0), null);
  });
});

describe("Accès", () => {
  test("un essai en cours ouvre l'accès", () => {
    const v = accesAutorise(
      { subscriptionStatus: "trialing", trialEndsAt: new Date(T0.getTime() + 5 * JOUR), gracePeriodEndsAt: null },
      T0,
    );
    assert.equal(v.ok, true);
    assert.equal(v.joursRestants, 5);
    assert.equal(v.bientotFini, false);
  });

  test("un essai EXPIRÉ ferme l'accès", () => {
    // Sans cette coupure, un inscrit d'un jour continuerait de générer des
    // réponses OpenAI et de consommer des SMS indéfiniment, sans jamais payer.
    const v = accesAutorise(
      { subscriptionStatus: "trialing", trialEndsAt: new Date(T0.getTime() - JOUR), gracePeriodEndsAt: null },
      T0,
    );
    assert.equal(v.ok, false);
    assert.equal(v.motif, "essai-termine");
  });

  test("les deux derniers jours sont signalés avant la coupure", () => {
    const v = accesAutorise(
      { subscriptionStatus: "trialing", trialEndsAt: new Date(T0.getTime() + 2 * JOUR), gracePeriodEndsAt: null },
      T0,
    );
    assert.equal(v.ok, true);
    assert.equal(v.bientotFini, true);
  });

  test("un abonné actif n'a pas de compte à rebours", () => {
    const v = accesAutorise(
      { subscriptionStatus: "active", trialEndsAt: null, gracePeriodEndsAt: null },
      T0,
    );
    assert.equal(v.ok, true);
    assert.equal(v.joursRestants, null);
  });

  test("un impayé garde l'accès pendant le délai de grâce", () => {
    // Il a déjà payé plusieurs mois : le couper n'accélère pas le paiement et
    // abîme la relation.
    const v = accesAutorise(
      { subscriptionStatus: "past_due", trialEndsAt: null, gracePeriodEndsAt: new Date(T0.getTime() + 3 * JOUR) },
      T0,
    );
    assert.equal(v.ok, true);
  });

  test("un impayé au-delà du délai de grâce est coupé", () => {
    const v = accesAutorise(
      { subscriptionStatus: "past_due", trialEndsAt: null, gracePeriodEndsAt: new Date(T0.getTime() - JOUR) },
      T0,
    );
    assert.equal(v.ok, false);
    assert.equal(v.motif, "impaye");
  });

  test("un impayé sans échéance est coupé, et non servi pour toujours", () => {
    const v = accesAutorise(
      { subscriptionStatus: "past_due", trialEndsAt: null, gracePeriodEndsAt: null },
      T0,
    );
    assert.deepEqual([v.ok, v.travailler], [false, false]);
  });

  test("un compte résilié est fermé", () => {
    const v = accesAutorise(
      { subscriptionStatus: "canceled", trialEndsAt: null, gracePeriodEndsAt: null },
      T0,
    );
    assert.equal(v.ok, false);
    assert.equal(v.motif, "resilie");
  });

  test("un statut `incomplete` ne donne AUCUN accès", () => {
    // Comptes antérieurs à la migration : ni essai, ni paiement.
    const v = accesAutorise(
      { subscriptionStatus: "incomplete", trialEndsAt: null, gracePeriodEndsAt: null },
      T0,
    );
    assert.equal(v.ok, false);
    assert.equal(v.motif, "jamais-active");
  });

  test("un `trialing` SANS date de fin ne fait JAMAIS travailler le produit", () => {
    /*
     * Le piège reste le même : un statut posé à la main sans date ouvrirait le
     * produit pour toujours. Ce qu'on refuse, c'est la DÉPENSE — génération IA,
     * SMS, relevé de position — et non l'entrée.
     *
     * La nuance vient de la migration 026 : sans date de fin, l'essai n'a pas
     * encore démarré, et c'est l'état normal de tout inscrit dont la fiche
     * Google n'est pas rattachée. Lui refuser l'entrée lui afficherait « votre
     * essai est terminé » le jour de son inscription.
     */
    const v = accesAutorise(
      { subscriptionStatus: "trialing", trialEndsAt: null, gracePeriodEndsAt: null },
      T0,
    );
    assert.equal(v.travailler, false, "rien ne doit être dépensé pour ce compte");
    assert.equal(v.ok, true, "il doit pouvoir entrer pour rattacher sa fiche");
    assert.equal(v.motif, "essai-pas-demarre");
    assert.equal(v.joursRestants, null, "aucun jour ne doit être décompté");
  });

  test("`travailler` est toujours faux quand l'accès est fermé", () => {
    // Invariant : on ne peut pas dépenser pour un compte qui ne peut pas
    // entrer. Sans ce test, un ajout futur pourrait les désaccorder.
    const etats = [
      { subscriptionStatus: "incomplete", trialEndsAt: null, gracePeriodEndsAt: null },
      { subscriptionStatus: "canceled", trialEndsAt: null, gracePeriodEndsAt: null },
      { subscriptionStatus: "trialing", trialEndsAt: new Date(T0.getTime() - 1), gracePeriodEndsAt: null },
    ];
    for (const e of etats) {
      const v = accesAutorise(e, T0);
      assert.equal(v.ok, false, e.subscriptionStatus);
      assert.equal(v.travailler, false, e.subscriptionStatus);
    }
  });
});

describe("Messages", () => {
  test("chaque motif a un message qui dit quoi faire", () => {
    for (const motif of ["essai-termine", "resilie", "jamais-active", "essai-pas-demarre"]) {
      const m = messageBlocage(motif);
      assert.ok(m.length > 20, `message trop court pour ${motif}`);
    }
  });

  test("la fin d'essai rassure sur ce qui est conservé", () => {
    // Un artisan qui craint de perdre son travail hésite à convertir.
    assert.match(messageBlocage("essai-termine"), /conserv/i);
  });
});
