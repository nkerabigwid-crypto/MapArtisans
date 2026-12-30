/**
 * Déo, 30.12.2026 : l'essai de 14 jours reste seulement pour Basique.
 *
 * Les vraies routes sont appelées. Stripe est remplacé à ses trois appels, et
 * les e-mails sont interceptés : rien ne sort de la machine.
 */
import { register } from "node:module";
import { pathToFileURL } from "node:url";
import { test, before, beforeEach, after, describe } from "node:test";
import assert from "node:assert/strict";
import StripeSdk from "stripe";

const SECRET = "whsec_essai_local";
Object.assign(process.env, {
  STRIPE_SECRET_KEY: "sk_test_essai_local",
  STRIPE_WEBHOOK_SECRET: SECRET,
  SESSION_SECRET: "s".repeat(40),
  FACTURATION_EMAIL: "nous@exemple.test",
  FACTURATION_RAISON_SOCIALE: "Essai",
  FACTURATION_ADRESSE: "Rue 1|1950 Sion",
  RESEND_API_KEY: "faux",
  EMAIL_FROM: "MapArtisans <essai@exemple.test>",
});

register(
  "data:text/javascript," +
    encodeURIComponent(`
      const ROOT = new URL("../../../../", ${JSON.stringify(import.meta.url)});
      export async function resolve(s, c, n) {
        if (s === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
        if (s === "next/server") return n("next/server.js", c);
        if (s.startsWith("@/")) return n(new URL(s.slice(2) + ".ts", ROOT).href, c);
        if (s.startsWith(".") && !/\\.[cm]?[jt]s$/.test(s)) {
          try { return await n(s + ".ts", c); } catch {}
        }
        return n(s, c);
      }
    `),
  pathToFileURL("./"),
);

const vraiFetch = globalThis.fetch;
let envois, demandes, arrets, panneArret;
let essai, checkout, gerer, webhook, repoMod, session, NextRequest;
before(async () => {
  globalThis.fetch = async (url, init) => {
    assert.match(String(url), /resend\.com/, "aucun autre service ne doit être appelé");
    envois.push(JSON.parse(init.body));
    return Response.json({ id: "x" });
  };
  ({ NextRequest } = await import("next/server.js"));
  essai = await import("../../essai.ts");
  repoMod = await import("../../repo.ts");
  session = await import("../../session.ts");
  checkout = await import("../../../../app/api/paiement/checkout/route.ts");
  gerer = await import("../../../../app/api/paiement/gerer/route.ts");
  webhook = await import("../../../../app/api/paiement/webhook/route.ts");

  const stripe = (await import("../stripe.ts")).getStripe();
  stripe.checkout.sessions.create = async (p) => {
    demandes.push(p);
    if (p.customer === "cus_disparu") {
      throw Object.assign(new Error("No such customer"), { code: "resource_missing", param: "customer" });
    }
    return { id: "cs_1", url: "https://stripe.exemple.test/payer" };
  };
  stripe.subscriptions.cancel = async (id, p) => {
    if (panneArret) throw new Error("Stripe ne répond pas");
    arrets.push([id, p.prorate]);
  };
  stripe.billingPortal.sessions.create = async (p) => ({ url: `https://stripe.exemple.test/${p.customer}` });
});
after(() => void (globalThis.fetch = vraiFetch));
beforeEach(() => {
  repoMod.__resetRepo();
  envois = [];
  demandes = [];
  arrets = [];
  panneArret = false;
});

let n = 0;
async function client() {
  const repo = repoMod.getRepo();
  const u = await repo.createUser(`f${++n}@exemple.test`, "mot-de-passe-long-12");
  await repo.createCompany({ userId: u.id, companyName: "Plomberie Test", tradeType: "plombier", country: "CH" });
  return { repo, u, lire: () => repo.findCompanyForUser(u.id) };
}
async function poster(route, uid, corps) {
  const cookie = `${session.sessionCookie.name}=${await session.createSession(uid)}`;
  return route.POST(
    new NextRequest("http://local/api", { method: "POST", headers: { cookie }, body: JSON.stringify(corps ?? {}) }),
  );
}
async function stripeEnvoie(type, objet, id = `evt_f${++n}`) {
  const payload = JSON.stringify({ id, object: "event", type, created: 1_798_675_200, data: { object: objet } });
  const signature = StripeSdk.webhooks.generateTestHeaderString({ payload, secret: SECRET });
  const r = await webhook.POST(
    new Request("http://local/api", { method: "POST", headers: { "stripe-signature": signature }, body: payload }),
  );
  assert.equal(r.status, 200);
}
const souscrit = (u, planId, abonnement, joursEssai = 0) =>
  stripeEnvoie("checkout.session.completed", {
    id: `cs_${++n}`, client_reference_id: u.id, customer: "cus_1", subscription: abonnement,
    metadata: { planId, userId: u.id, joursEssai: String(joursEssai) },
  });
const facture = (u, planId, abonnement, amount_paid, id = `in_f${++n}`) => ({
  id, amount_paid,
  parent: { subscription_details: { subscription: abonnement, metadata: { userId: u.id, planId } } },
});
const factures = () => envois.filter((e) => e.attachments?.length);

describe("Qui a droit aux jours gratuits", () => {
  const le = new Date("2026-12-30T12:00:00Z");
  const dans = (jours) => new Date(le.getTime() + jours * 86_400_000);
  const neuf = { subscriptionStatus: "trialing", trialEndsAt: null };

  test("Basique seulement", () => {
    assert.equal(essai.joursOfferts("basique", neuf, le), 14);
    assert.equal(essai.joursOfferts("essentiel", neuf, le), 0);
    assert.equal(essai.joursOfferts("professionnel", neuf, le), 0);
  });

  test("les jours qui restent, sans jamais en rouvrir quatorze", () => {
    const en = (trialEndsAt) => essai.joursOfferts("basique", { ...neuf, trialEndsAt }, le);
    assert.equal(en(dans(5)), 5);
    assert.equal(en(dans(-1)), 0);
  });

  test("ni un abonné, ni un ancien abonné", () => {
    for (const subscriptionStatus of ["active", "past_due", "canceled"]) {
      assert.equal(essai.joursOfferts("basique", { subscriptionStatus, trialEndsAt: null }, le), 0);
    }
  });
});

describe("Ce qui est demandé à Stripe", () => {
  for (const [planId, centimes, jours] of [
    ["basique", 4900, 14],
    ["essentiel", 9900, undefined],
    ["professionnel", undefined, undefined],
  ]) {
    test(`${planId} : ${jours ? "14 jours, puis le premier paiement" : "payé tout de suite"}, carte demandée`, async () => {
      const { u } = await client();
      assert.equal((await poster(checkout, u.id, { planId })).status, 200);
      const [d] = demandes;
      assert.equal(d.subscription_data.trial_period_days, jours);
      assert.equal(d.payment_method_collection, "always");
      if (centimes) assert.equal(d.line_items[0].price_data.unit_amount, centimes);
    });
  }

  test("pas deux fois la même formule, mais une autre oui, avec le même client Stripe", async () => {
    const { u } = await client();
    await souscrit(u, "basique", "sub_1", 14);
    assert.equal((await poster(checkout, u.id, { planId: "basique" })).status, 409);
    assert.equal(demandes.length, 0);
    assert.equal((await poster(checkout, u.id, { planId: "essentiel" })).status, 200);
    assert.equal(demandes[0].customer, "cus_1");
  });

  test("un client Stripe créé avec l'ancienne clé ne bloque pas le paiement", async () => {
    const { repo, u } = await client();
    await repo.majAbonnement({ userId: u.id, statut: "canceled", stripeCustomerId: "cus_disparu" });
    assert.equal((await poster(checkout, u.id, { planId: "basique" })).status, 200);
    assert.equal(demandes[1].customer_email, u.email);
  });

  test("l'espace client s'ouvre pour son propre compte, et seulement s'il a souscrit", async () => {
    const { u } = await client();
    assert.equal((await poster(gerer, u.id)).status, 409);
    await souscrit(u, "basique", "sub_1", 14);
    assert.match((await (await poster(gerer, u.id)).json()).url, /cus_1$/);
  });
});

describe("La facture suit l'argent", () => {
  test("pendant les jours gratuits : aucune facture, et la date du premier paiement", async () => {
    const { u, lire } = await client();
    await souscrit(u, "basique", "sub_1", 14);
    await stripeEnvoie("invoice.paid", facture(u, "basique", "sub_1", 0));
    assert.equal(factures().length, 0);
    assert.equal(envois.length, 1);
    // 31.12.2026 + 14 jours.
    assert.match(envois[0].text, /Rien n'est prélevé avant le 14 janvier 2027/);
    assert.equal((await lire()).subscriptionStatus, "active");
  });

  test("une par mois payé, jamais deux pour le même paiement", async () => {
    const { u } = await client();
    await souscrit(u, "essentiel", "sub_1");
    const premier = facture(u, "essentiel", "sub_1", 9900);
    await stripeEnvoie("invoice.paid", premier, "evt_meme");
    await stripeEnvoie("invoice.paid", premier, "evt_meme");
    assert.equal(factures().length, 1);
    await stripeEnvoie("invoice.paid", facture(u, "essentiel", "sub_1", 9900));
    assert.equal(factures().length, 2);
  });
});

describe("Changer de formule", () => {
  test("l'ancien abonnement s'arrête, et son arrêt ne coupe pas le client", async () => {
    const { u, lire } = await client();
    await souscrit(u, "basique", "sub_1");
    await souscrit(u, "essentiel", "sub_2");
    assert.deepEqual(arrets, [["sub_1", true]]);
    await stripeEnvoie("customer.subscription.deleted", { id: "sub_1", metadata: { userId: u.id } });
    await stripeEnvoie("invoice.payment_failed", facture(u, "basique", "sub_1", 0));
    await stripeEnvoie("invoice.paid", facture(u, "basique", "sub_1", 4900));
    const c = await lire();
    assert.deepEqual([c.subscriptionStatus, c.planId, c.planAmount], ["active", "essentiel", 99]);
    await stripeEnvoie("customer.subscription.deleted", { id: "sub_2", metadata: { userId: u.id } });
    assert.equal((await lire()).subscriptionStatus, "canceled");
  });

  test("pas d'avoir sur un mois impayé", async () => {
    const { u } = await client();
    await souscrit(u, "basique", "sub_1");
    await stripeEnvoie("invoice.payment_failed", facture(u, "basique", "sub_1", 0));
    await souscrit(u, "essentiel", "sub_2");
    assert.deepEqual(arrets, [["sub_1", false]]);
  });

  test("si l'ancien ne s'arrête pas, nous sommes prévenus", async () => {
    const { u } = await client();
    await souscrit(u, "basique", "sub_1");
    panneArret = true;
    await souscrit(u, "essentiel", "sub_2");
    const alerte = envois.find((e) => [e.to].flat()[0] === "nous@exemple.test");
    assert.match(alerte.text, /sub_1[\s\S]*deux fois/);
  });
});

test("une carte refusée en souscrivant ne coupe pas l'essai, et ne rouvre pas un compte résilié", async () => {
  const { repo, u, lire } = await client();
  await stripeEnvoie("invoice.payment_failed", facture(u, "essentiel", "sub_x", 0));
  assert.equal((await lire()).subscriptionStatus, "trialing");
  await repo.majAbonnement({ userId: u.id, statut: "canceled" });
  await stripeEnvoie("invoice.payment_failed", facture(u, "essentiel", "sub_x", 0));
  assert.equal((await lire()).subscriptionStatus, "canceled");
});
