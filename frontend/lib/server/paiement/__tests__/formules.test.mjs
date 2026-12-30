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
let envois, demandes, arrets, panneArret, abonnementStripe, bons, retenues;
let essai, arret, checkout, gerer, webhook, repoMod, session, NextRequest;
before(async () => {
  globalThis.fetch = async (url, init) => {
    assert.match(String(url), /resend\.com/, "aucun autre service ne doit être appelé");
    envois.push(JSON.parse(init.body));
    return Response.json({ id: "x" });
  };
  ({ NextRequest } = await import("next/server.js"));
  essai = await import("../../essai.ts");
  arret = await import("../arret.ts");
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
  stripe.subscriptions.retrieve = async () => {
    if (!abonnementStripe) throw new Error("Stripe ne répond pas");
    return abonnementStripe;
  };
  stripe.subscriptions.update = async (id, p) => {
    retenues.push([id, p.payment_settings.save_default_payment_method]);
  };
  stripe.coupons.create = async (p) => {
    bons.push(p);
    return { id: `bon_${bons.length}` };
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
  abonnementStripe = null;
  bons = [];
  retenues = [];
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
const souscrit = (u, planId, abonnement, joursEssai = 0, plus = {}) =>
  stripeEnvoie("checkout.session.completed", {
    id: `cs_${++n}`, client_reference_id: u.id, customer: "cus_1", subscription: abonnement,
    metadata: { planId, userId: u.id, joursEssai: String(joursEssai), ...plus },
  });
const facture = (u, planId, abonnement, amount_paid, id = `in_f${++n}`, periode = "mois") => ({
  id, amount_paid, hosted_invoice_url: `https://stripe.exemple.test/regler/${id}`,
  parent: { subscription_details: { subscription: abonnement, metadata: { userId: u.id, planId, periode } } },
});
const refuse = (u, abonnement = "sub_1") =>
  stripeEnvoie("invoice.payment_failed", facture(u, "basique", abonnement, 0));
const a = (adresse) => envois.filter((e) => [e.to].flat()[0] === adresse);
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

describe("Payer à l'année, 10 % de moins", () => {
  for (const [planId, centimes, parMois] of [
    ["basique", 52920, 44.1],
    ["essentiel", 106920, 89.1],
    ["professionnel", 160920, 134.1],
  ]) {
    test(`${planId} : ${centimes / 100} CHF en une fois, une fois par an`, async () => {
      const { u, lire } = await client();
      assert.equal((await poster(checkout, u.id, { planId, periode: "an" })).status, 200);
      const { price_data: prix } = demandes[0].line_items[0];
      assert.deepEqual([prix.unit_amount, prix.recurring.interval], [centimes, "year"]);
      assert.equal(demandes[0].subscription_data.metadata.periode, "an");

      const repo = repoMod.getRepo();
      const { creerFacture } = repo;
      let designation;
      repo.creerFacture = (f) => ((designation = f.designation), creerFacture.call(repo, f));
      await souscrit(u, planId, "sub_1", 0, { periode: "an" });
      await stripeEnvoie("invoice.paid", facture(u, planId, "sub_1", centimes, undefined, "an"));
      const c = await lire();
      // Notre revenu mensuel additionne `planAmount` : il reste par mois.
      assert.deepEqual([c.periode, c.planAmount], ["an", parMois]);
      assert.match(envois[0].text, new RegExp(`${(centimes / 100).toFixed(2)} CHF / an`));
      assert.equal(factures().length, 1);
      repo.creerFacture = creerFacture;
      assert.match(designation, /— 1 an$/);
    });
  }

  test("les jours gratuits de Basique valent aussi à l'année", async () => {
    const { u } = await client();
    await poster(checkout, u.id, { planId: "basique", periode: "an" });
    assert.equal(demandes[0].subscription_data.trial_period_days, 14);
  });

  test("passer du mois à l'année : la même formule est permise, et le reste du mois est déduit", async () => {
    const { u } = await client();
    await souscrit(u, "essentiel", "sub_1");
    const t = Date.now() / 1000;
    // La moitié du mois est encore à lui.
    abonnementStripe = {
      status: "active",
      items: { data: [{ current_period_start: t - 100_000, current_period_end: t + 100_000, price: { unit_amount: 9900 } }] },
    };
    assert.equal((await poster(checkout, u.id, { planId: "essentiel", periode: "mois" })).status, 409);
    assert.equal((await poster(checkout, u.id, { planId: "essentiel", periode: "an" })).status, 200);
    assert.ok(Math.abs(bons[0].amount_off - 4950) <= 1, String(bons[0].amount_off));
    assert.deepEqual(demandes[0].discounts, [{ coupon: "bon_1" }]);
    // Déjà déduit : un avoir en plus le lui rendrait deux fois.
    await souscrit(u, "essentiel", "sub_2", 0, { periode: "an", ...demandes[0].metadata });
    assert.deepEqual(arrets, [["sub_1", false]]);
  });

  test("un reste plus grand que le nouveau prix devient un avoir", async () => {
    const { u } = await client();
    await souscrit(u, "professionnel", "sub_1", 0, { periode: "an" });
    const t = Date.now() / 1000;
    abonnementStripe = {
      status: "active",
      items: { data: [{ current_period_start: t - 1, current_period_end: t + 31_536_000, price: { unit_amount: 160920 } }] },
    };
    await poster(checkout, u.id, { planId: "basique", periode: "mois" });
    assert.equal(bons.length, 0);
    assert.equal(demandes[0].discounts, undefined);
    await souscrit(u, "basique", "sub_2", 0, demandes[0].metadata);
    assert.deepEqual(arrets, [["sub_1", true]]);
  });

  test("si Stripe ne donne pas le reste, le paiement s'ouvre quand même", async () => {
    const { u } = await client();
    await souscrit(u, "basique", "sub_1");
    assert.equal((await poster(checkout, u.id, { planId: "essentiel" })).status, 200);
    assert.equal(demandes[0].metadata.resteDeduit, "non");
  });
});

describe("Sans paiement, nos services s'arrêtent", () => {
  const JOUR = 86_400_000;
  const dans = (jours) => new Date(Date.now() + jours * JOUR);
  // L'expéditeur : le planificateur ne connaît pas l'adresse de facturation.
  const NOUS = "essai@exemple.test";

  test("sept jours, comptés du premier refus et non du dernier", async () => {
    const { u, lire } = await client();
    await souscrit(u, "basique", "sub_1");
    await refuse(u);
    const echeance = (await lire()).gracePeriodEndsAt;
    assert.ok(Math.abs(echeance - dans(7)) < 5000);
    await new Promise((r) => setTimeout(r, 5));
    await refuse(u);
    assert.equal((await lire()).gracePeriodEndsAt.getTime(), echeance.getTime());

    const c = await lire();
    assert.equal(essai.accesAutorise(c, dans(6)).travailler, true);
    const apres = essai.accesAutorise(c, dans(8));
    assert.deepEqual([apres.ok, apres.travailler, apres.motif], [false, false, "impaye"]);

    // Un seul e-mail pour les deux refus, avec le lien pour régler.
    const lettres = a(u.email).filter((e) => /refusé/.test(e.subject));
    assert.equal(lettres.length, 1);
    assert.match(lettres[0].text, /stripe\.exemple\.test\/regler/);
  });

  test("à l'échéance : le client et nous sommes prévenus, une seule fois", async () => {
    const { repo, u } = await client();
    await souscrit(u, "basique", "sub_1");
    await refuse(u);
    envois = [];
    assert.equal(await arret.annoncerArrets(repo, dans(6)), 0);
    assert.equal(await arret.annoncerArrets(repo, dans(8)), 1);
    assert.equal(await arret.annoncerArrets(repo, dans(9)), 0);
    assert.match(a(u.email)[0].text, /nos services pour Plomberie Test sont arrêtés/);
    assert.match(a(NOUS)[0].text, /À arrêter à la main/);
    // Stripe finit par résilier : tout le monde le sait déjà.
    await stripeEnvoie("customer.subscription.deleted", { id: "sub_1", metadata: { userId: u.id } });
    assert.equal(envois.length, 2);
  });

  test("il paie : tout reprend, et le prochain refus lui redonne sept jours", async () => {
    const { repo, u, lire } = await client();
    await souscrit(u, "basique", "sub_1");
    await refuse(u);
    await arret.annoncerArrets(repo, dans(8));
    envois = [];
    await stripeEnvoie("invoice.paid", facture(u, "basique", "sub_1", 4900));
    const c = await lire();
    assert.equal(essai.accesAutorise(c, dans(30)).travailler, true);
    assert.deepEqual([c.gracePeriodEndsAt, c.arretSignaleLe], [null, null]);
    assert.ok(a(NOUS).some((e) => /^Reprendre le travail/.test(e.subject)));
    await refuse(u);
    assert.ok(Math.abs((await lire()).gracePeriodEndsAt - dans(7)) < 5000);
  });

  test("une résiliation nous prévient aussi", async () => {
    const { u } = await client();
    await souscrit(u, "basique", "sub_1");
    envois = [];
    await stripeEnvoie("customer.subscription.deleted", { id: "sub_1", metadata: { userId: u.id } });
    assert.match(a(u.email)[0].text, /est terminé/);
    assert.match(a(NOUS)[0].subject, /n'a plus d'abonnement/);
  });

  test("« Payer maintenant » ouvre la facture refusée, et la nouvelle carte est gardée", async () => {
    const { u } = await client();
    await souscrit(u, "basique", "sub_1");
    assert.deepEqual(retenues, [["sub_1", "on_subscription"]]);
    abonnementStripe = { latest_invoice: { status: "open", hosted_invoice_url: "https://stripe.exemple.test/regler" } };
    const url = async (corps) => (await (await poster(gerer, u.id, corps)).json()).url;
    assert.match(await url({ payer: true }), /regler$/);
    assert.match(await url({}), /cus_1$/);
    abonnementStripe = null;
    assert.match(await url({ payer: true }), /cus_1$/);
  });

  test("les services qui nous coûtent répondent non", async () => {
    const { repo, u } = await client();
    const c = await repo.findCompanyForUser(u.id);
    const fiche = await repo.upsertGoogleProfile({
      companyId: c.id, googleLocationId: `sans-acces:${u.id}`, businessName: "Plomberie Test", city: "Sion",
      placeId: "ChIJ_essai",
    });
    await repo.majAbonnement({ userId: u.id, statut: "canceled", planId: "professionnel" });
    const ficheId = fiche?.id ?? (await repo.listProfilesForUser(u.id))[0].id;
    for (const [chemin, corps] of [
      ["posts", { ficheId, sujet: "conseil" }],
      ["mots-cles", { profileId: ficheId, motCle: "plombier sion" }],
      ["rendez-vous", { ficheId }],
      ["avis/reponse", { ficheId, note: 5 }],
      ["avis/demander", { profileId: ficheId, clientPhone: "+41791234567", phone: "+41791234567" }],
      ["fiche/rechercher", { nom: "Plomberie", ville: "Sion" }],
      ["fiche/rattacher", { jeton: "x" }],
    ]) {
      const route = await import(`../../../../app/api/${chemin}/route.ts`);
      const r = await poster(route, u.id, corps);
      const texte = JSON.stringify(await r.json());
      assert.ok([402, 403].includes(r.status) && /arrêté/.test(texte), `${chemin} : ${r.status} ${texte}`);
    }
    assert.equal(envois.length, 0);
  });
});
