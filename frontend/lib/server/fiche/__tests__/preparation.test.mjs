/**
 * Du paiement encaissé à la fiche en ligne : un vrai message Stripe signé entre
 * par la vraie route. Aucun e-mail ne part : l'envoi est remplacé.
 */
import { register } from "node:module";
import { pathToFileURL } from "node:url";
import { test, before, beforeEach, after, describe } from "node:test";
import assert from "node:assert/strict";
import Stripe from "stripe";

const SECRET = "whsec_essai_local";
process.env.STRIPE_SECRET_KEY = "sk_test_essai_local";
process.env.STRIPE_WEBHOOK_SECRET = SECRET;
process.env.SESSION_SECRET = "s".repeat(40);
process.env.FACTURATION_EMAIL = "nous@exemple.test";
process.env.RESEND_API_KEY = "faux";
process.env.EMAIL_FROM = "MapArtisans <essai@exemple.test>";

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
let envois = [];
let panne = false;
let webhook, reponses, repoMod, prep, jeton;
before(async () => {
  globalThis.fetch = async (url, init) => {
    assert.match(String(url), /resend\.com/, "aucun autre service ne doit être appelé");
    if (panne) return new Response("{}", { status: 500 });
    envois.push(JSON.parse(init.body));
    return Response.json({ id: "x" });
  };
  webhook = await import("../../../../app/api/paiement/webhook/route.ts");
  reponses = await import("../../../../app/api/fiche/infos/route.ts");
  repoMod = await import("../../repo.ts");
  prep = await import("../preparation.ts");
  jeton = await import("../../avis/jeton.ts");
});
after(() => void (globalThis.fetch = vraiFetch));
beforeEach(() => {
  repoMod.__resetRepo();
  envois = [];
  panne = false;
});

let n = 0;
/** Un message comme Stripe l'envoie, signé avec le secret du webhook. */
async function stripeEnvoie(objet, { type = "invoice.paid", id = `evt_${++n}` } = {}) {
  const corps = JSON.stringify({ id, object: "event", type, data: { object: objet } });
  const signature = Stripe.webhooks.generateTestHeaderString({ payload: corps, secret: SECRET });
  return webhook.POST(
    new Request("http://local/api/paiement/webhook", {
      method: "POST",
      headers: { "stripe-signature": signature },
      body: corps,
    }),
  );
}
const facture = (userId, montant = 4900) => ({
  id: `in_${++n}`,
  object: "invoice",
  amount_paid: montant,
  parent: { subscription_details: { metadata: { userId, planId: "basique" } } },
});

async function client(statut = "trialing") {
  const repo = repoMod.getRepo();
  const u = await repo.createUser(`c${++n}@exemple.test`, "mot-de-passe-long-12");
  await repo.createCompany({ userId: u.id, companyName: "Plomberie Test", tradeType: "plombier", country: "CH" });
  if (statut !== "trialing") await repo.majAbonnement({ userId: u.id, statut });
  return { repo, u, c: await repo.findCompanyForUser(u.id) };
}
const REPONSES = {
  dejaFiche: false, nom: "Plomberie Test", activite: "Plombier", adresse: "Rue 1, 1950 Sion",
  zone: "Sion, Sierre", horaires: "Lundi à vendredi", telephone: "027 000 00 00", site: "",
  services: "Dépannage", description: "",
};
const repondre = (corps) =>
  reponses.POST(new Request("http://local/api/fiche/infos", { method: "POST", body: JSON.stringify(corps) }));

describe("Le premier mois encaissé lance la fiche", () => {
  test("le client reçoit ses questions, et nous l'annonce", async () => {
    const { repo, u, c } = await client();
    assert.equal((await stripeEnvoie(facture(u.id))).status, 200);
    assert.deepEqual(envois.map((e) => [e.to].flat()[0]), [u.email, "nous@exemple.test"]);
    assert.ok(envois[0].text.includes(prep.lienInfos(c.id)));
    assert.match(envois[1].subject, /a payé/);
    assert.equal(prep.etapePreparation(await repo.getPreparationFiche(c.id)), "infos");
    assert.equal((await repo.findCompanyForUser(u.id)).subscriptionStatus, "active");
  });

  test("les 14 jours gratuits ne lancent rien : la facture est de 0 CHF", async () => {
    const { repo, u, c } = await client();
    await stripeEnvoie(facture(u.id, 0));
    assert.equal(envois.length, 0);
    assert.equal(await repo.getPreparationFiche(c.id), null);
  });

  test("ni un message répété, ni le deuxième mois ne recommencent", async () => {
    const { u } = await client();
    const f = facture(u.id);
    await stripeEnvoie(f, { id: "evt_double" });
    await stripeEnvoie(f, { id: "evt_double" });
    await stripeEnvoie(facture(u.id));
    assert.equal(envois.length, 2);
  });

  test("l'ancienne forme des factures Stripe est lue aussi", async () => {
    const { repo, u, c } = await client();
    await stripeEnvoie({ id: "in_v", amount_paid: 4900, subscription_details: { metadata: { userId: u.id } } });
    assert.ok(await repo.getPreparationFiche(c.id));
  });

  test("des e-mails en panne ne font pas échouer le paiement, et le client reste dans la liste", async () => {
    const { repo, u } = await client();
    panne = true;
    assert.equal((await stripeEnvoie(facture(u.id))).status, 200);
    assert.equal((await repo.listerPreparationsFiche()).length, 1);
  });

  test("régler une dernière facture ne rouvre pas un abonnement résilié", async () => {
    const { repo, u } = await client("canceled");
    await stripeEnvoie(facture(u.id));
    assert.equal((await repo.findCompanyForUser(u.id)).subscriptionStatus, "canceled");
  });
});

describe("Les réponses du client", () => {
  test("arrivent chez nous, puis la fiche en ligne lui est annoncée une fois", async () => {
    const { repo, u, c } = await client();
    await stripeEnvoie(facture(u.id));
    envois = [];

    assert.equal((await repondre({ ...REPONSES, jeton: jeton.jetonFiche(c.id) })).status, 200);
    assert.equal([envois[0].to].flat()[0], "nous@exemple.test");
    assert.match(envois[0].text, /à créer[\s\S]*Rue 1, 1950 Sion/);

    const p = await repo.getPreparationFiche(c.id);
    assert.equal(prep.etapePreparation(p), "en_cours");
    await prep.terminerPreparation(repo, p);
    await prep.terminerPreparation(repo, p);
    const annonces = envois.filter((e) => /en ligne/.test(e.subject));
    assert.equal(annonces.length, 1);
    // Sa nouvelle fiche n'est pas encore rattachée : sans ce geste, rien ne démarre.
    assert.match(annonces[0].text, /retrouvez-la par son nom/);
    assert.equal((await repondre({ ...REPONSES, jeton: jeton.jetonFiche(c.id) })).status, 409);
  });

  test("un lien inventé, ou celui d'un avis, n'ouvre rien", async () => {
    const { u, c } = await client();
    await stripeEnvoie(facture(u.id));
    for (const faux of [`${c.id}.${"a".repeat(43)}`, jeton.jetonAvis(c.id), null]) {
      assert.equal((await repondre({ ...REPONSES, jeton: faux })).status, 404);
    }
  });

  test("ce qui manque est nommé", async () => {
    const { u, c } = await client();
    await stripeEnvoie(facture(u.id));
    const r = await repondre({ ...REPONSES, horaires: " ", jeton: jeton.jetonFiche(c.id) });
    assert.equal(r.status, 400);
    assert.match((await r.json()).error, /horaires/);
  });
});
