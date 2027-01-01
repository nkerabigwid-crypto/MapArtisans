/**
 * La collecte du diagnostic et ses routes. Google est remplacé : rien ne sort
 * de la machine.
 */
import { test, describe, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { pathToFileURL } from "node:url";

process.env.SESSION_SECRET = "s".repeat(40);
process.env.GOOGLE_PLACES_API_KEY = "factice";

const ROOT = pathToFileURL(process.cwd() + "/").href;
register(
  "data:text/javascript," +
    encodeURIComponent(`
      const ROOT = ${JSON.stringify(ROOT)};
      // Le compteur du jour vit dans Redis : ici, il répond ce que le test décide.
      const QUOTA = "data:text/javascript,export const permisAujourdhui = async (...a) => globalThis.__permis(...a)";
      export async function resolve(s, c, n) {
        if (s === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
        if (s === "@/lib/server/quotaJour") return { url: QUOTA, shortCircuit: true };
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

const MOI = "ChIJ_moi";
const vraiFetch = globalThis.fetch;
let suiviIa, routeIa, diag, publique, repoMod, session, routeDiag, routeMots, routeProg, NextRequest;
let appels, pannes;

/** Google en miniature : deux recherches, trois fiches. */
async function google(url, init) {
  const u = String(url);
  assert.match(u, /^https:\/\/places\.googleapis\.com\//, "aucun autre service ne doit être appelé");
  const corps = init.body ? JSON.parse(init.body) : null;
  const champs = init.headers["X-Goog-FieldMask"];
  appels.push({ u, champs, corps });
  if (pannes.some((p) => p.test(u + champs))) return Response.json({ error: {} }, { status: 503 });
  if (corps?.textQuery === "vtc sion") {
    return Response.json({
      places: [
        { id: MOI, displayName: { text: "ValTransfer Sion" }, userRatingCount: 12 },
        { id: "ChIJ_sion", displayName: { text: "Taxi Sion" }, userRatingCount: 574 },
      ],
    });
  }
  if (corps) return Response.json({ places: [{ id: "ChIJ_sion" }, { id: "x" }, { id: "y" }, { id: MOI }] });
  if (u.includes(MOI)) {
    return Response.json({
      displayName: { text: "ValTransfer Sion" }, businessStatus: "OPERATIONAL", rating: 4.7,
      userRatingCount: 12, websiteUri: "https://www.facebook.com/valtransfer", nationalPhoneNumber: "078 265 93 40",
      internationalPhoneNumber: "+41 78 265 93 40", primaryType: "taxi_service", types: ["taxi_service"],
      regularOpeningHours: { periods: [{}] }, primaryTypeDisplayName: { text: "Service de taxi" },
      photos: [
        { authorAttributions: [{ displayName: "ValTransfer Sion" }] },
        ...Array(9).fill({ authorAttributions: [{ displayName: "Un client" }] }),
      ],
    });
  }
  return Response.json({ displayName: { text: "Taxi Service Valais" } });
}

before(async () => {
  ({ NextRequest } = await import("next/server.js"));
  repoMod = await import("../../repo.ts");
  session = await import("../../session.ts");
  diag = await import("../diagnostic.ts");
  publique = await import("../fichePublique.ts");
  routeProg = await import("../../../../app/api/fiche/programme/route.ts");
  suiviIa = await import("../suiviVisibiliteIa.ts");
  routeIa = await import("../../../../app/api/fiche/visibilite-ia/route.ts");
  routeDiag = await import("../../../../app/api/fiche/diagnostic/route.ts");
  routeMots = await import("../../../../app/api/mots-cles/route.ts");
});
beforeEach(() => {
  repoMod.__resetRepo();
  globalThis.fetch = google;
  globalThis.__permis = async () => true;
  appels = [];
  pannes = [];
});
after(() => {
  globalThis.fetch = vraiFetch;
});

async function client(email = "vtc@exemple.test") {
  const repo = repoMod.getRepo();
  const u = await repo.createUser(email, "mot-de-passe-long-12");
  const c = await repo.createCompany({ userId: u.id, companyName: "ValTransfer", tradeType: "vtc", country: "CH" });
  await repo.demarrerEssaiSiPremiereFiche(c.id, new Date(Date.now() + 14 * 864e5));
  const fiche = await repo.upsertGoogleProfile({
    companyId: c.id, googleLocationId: `sans-acces:${u.id}`, placeId: MOI, businessName: "ValTransfer Sion",
    address: null, city: "SION", latitude: 46.2327, longitude: 7.3673, accessTokenEnc: null, refreshTokenEnc: null,
  });
  await repo.creerMotCleSuivi(fiche.id, "vtc sion");
  await repo.enregistrerReleve({
    googleProfileId: fiche.id, motCle: "vtc sion", le: new Date(),
    points: Array.from({ length: 9 }, (_, i) => ({
      label: `A${i}`, area: "Centre", lat: 46, lng: 7, position: i ? 2 : 1,
      topCompetitorPlaceId: i ? "ChIJ_valais" : null,
    })),
  });
  return { repo, u, fiche, entreprise: await repo.findCompanyForUser(u.id) };
}

async function appeler(route, methode, uid, chemin, corps) {
  const headers = { "content-type": "application/json" };
  if (uid) headers.cookie = `${session.sessionCookie.name}=${await session.createSession(uid)}`;
  const r = await route[methode](
    new NextRequest(`https://exemple.test${chemin}`, {
      method: methode, headers, body: corps ? JSON.stringify(corps) : undefined,
    }),
  );
  return { statut: r.status, corps: await r.json(), cache: r.headers.get("cache-control") };
}
const lire = (uid, id) => appeler(routeDiag, "GET", uid, `/api/fiche/diagnostic?profileId=${id}`);

describe("Recherche conseillée", () => {
  test("le mot des clients, pas celui du métier, et seulement s'il n'est pas suivi", () => {
    const r = (...a) => diag.rechercheConseillee(...a)?.motCle ?? null;
    assert.equal(r("vtc", "SION", ["vtc sion"]), "taxi sion");
    assert.equal(r("vtc", "Sion", ["Taxi  Sion"]), null);
    assert.equal(r("electricien", "Sion", ["electricien sion"]), null);
    assert.equal(r("plombier", "Sion", ["dépannage chauffage sion"]), "plombier sion");
    assert.equal(r("autre", "Sion", []), null);
    assert.equal(r("vtc", " ", []), null);
  });
});

describe("Collecte", () => {
  test("le nom du premier est demandé à Google, pour la carte et pour le rapport", async () => {
    const { repo, fiche, entreprise } = await client();
    const d = await diag.diagnostiquer(repo, fiche, entreprise);
    assert.deepEqual(d.noms, { ChIJ_sion: "Taxi Sion", ChIJ_valais: "Taxi Service Valais" });
    const r = d.defauts.find((x) => x.id === "recherche");
    assert.match(r.titre, /« taxi sion » : vous êtes 4e/);
    assert.match(r.constat, /Le premier est Taxi Sion/);
  });

  test("quatre appels, et rien qui nous ferait passer au tarif des avis", async () => {
    const { repo, fiche, entreprise } = await client();
    await diag.diagnostiquer(repo, fiche, entreprise);
    assert.equal(appels.length, 4);
    for (const a of appels) assert.doesNotMatch(a.champs, /reviews|editorialSummary|\*/);
    // La position de l'autre recherche reste dans le palier gratuit.
    assert.equal(appels.find((a) => a.corps?.textQuery === "taxi sion").champs, "places.id");
  });

  test("les concurrents manquent : le rapport sort quand même", async (t) => {
    t.mock.method(console, "error", () => {});
    const { repo, fiche, entreprise } = await client();
    pannes = [/searchText/];
    const d = await diag.diagnostiquer(repo, fiche, entreprise);
    assert.equal(d.controles.find((c) => c.id === "note").constat, "4,7 sur 5");
    assert.ok(!d.defauts.some((x) => x.id === "recherche"));
  });
});

describe("Le site indiqué sur la fiche", () => {
  const NUMEROS = ["0782659340", "41782659340"];
  const lireAvec = (html, adresse = "https://valtransfer.test/", final = adresse) =>
    publique.verifierSite(adresse, NUMEROS, async () => (html === null ? null : { url: new URL(final), html }));

  test("le même numéro, quelle que soit sa mise en forme", async () => {
    for (const html of ["078 265 93 40", "078.265.93.40", "+41 (0)78 265 93 40", "078&nbsp;265&nbsp;93&nbsp;40", 'href="tel:+41782659340"']) {
      assert.deepEqual(await lireAvec(html), { ouvert: true, securise: true, memeTelephone: true }, html);
    }
    assert.equal((await lireAvec("021 539 43 88")).memeTelephone, false);
  });

  test("http sans redirection, page illisible, page Facebook, adresse interne", async () => {
    assert.equal((await lireAvec("x", "http://valtransfer.test/")).securise, false);
    assert.equal((await lireAvec("x", "http://valtransfer.test/", "https://valtransfer.test/")).securise, true);
    assert.equal((await lireAvec(null)).ouvert, false);
    for (const a of ["https://www.facebook.com/x", "http://127.0.0.1/", "http://localhost/", null]) {
      assert.equal(await publique.verifierSite(a, NUMEROS, () => assert.fail("rien ne doit être lu")), null, String(a));
    }
  });
});

describe("Première mesure Visibilité IA, offerte", () => {
  const oui = async () => true;
  const poserAvec = (reponses) => {
    const posees = [];
    return { posees, poser: async (q) => (posees.push(q), reponses[posees.length - 1]) };
  };

  test("trois questions, une seule fois, puis le rapport le dit", async () => {
    const { repo, fiche, entreprise } = await client();
    assert.equal(await suiviIa.mesurePourRapport(repo, fiche, entreprise), "possible");
    const ia = poserAvec(["Appelez Taxi Sion.", "Val Transfer répond vite.", "Taxi Omar."]);
    assert.equal(await suiviIa.mesurerUneFois(repo, fiche, entreprise, oui, ia), "fait");
    assert.ok(ia.posees.every((q) => !/valtransfer/i.test(q)), "jamais son nom dans la question");

    const d = await diag.diagnostiquer(repo, fiche, entreprise);
    assert.equal(d.controles.find((c) => c.id === "ia").constat, "Cité 1 fois sur 3");
    const jamais = () => assert.fail("une deuxième mesure serait payée");
    assert.equal(await suiviIa.mesurerUneFois(repo, fiche, entreprise, jamais, { poser: jamais }), "fait");
  });

  test("plafond, panne et nom non mesurable : rien n'est enregistré", async () => {
    const { repo, fiche, entreprise } = await client();
    const jamais = () => assert.fail("rien ne doit être demandé");
    assert.equal(await suiviIa.mesurerUneFois(repo, fiche, entreprise, async () => false, { poser: jamais }), "plafond");
    await assert.rejects(suiviIa.mesurerUneFois(repo, fiche, entreprise, oui, { poser: async () => { throw new Error("panne"); } }));
    const banal = { ...fiche, businessName: "VTC Sion" };
    assert.equal(await suiviIa.mesurePourRapport(repo, banal, entreprise), null);
    assert.equal(await suiviIa.mesurerUneFois(repo, banal, entreprise, jamais), "impossible");
    assert.equal(await suiviIa.mesurerUneFois(repo, fiche, { ...entreprise, planId: "essentiel" }, jamais), "impossible");
    assert.equal(await suiviIa.mesurePourRapport(repo, fiche, entreprise), "possible");
  });

  test("la route : connexion, propriétaire, abonnement arrêté, plafond", async () => {
    const { repo, u, fiche } = await client();
    const autre = await client("autre@exemple.test");
    const demander = (uid) => appeler(routeIa, "POST", uid, "/api/fiche/visibilite-ia", { profileId: fiche.id });
    assert.equal((await demander(null)).statut, 401);
    assert.equal((await demander(autre.u.id)).statut, 404);
    globalThis.__permis = async () => false;
    assert.equal((await demander(u.id)).statut, 429);
    await repo.majAbonnement({ userId: u.id, statut: "canceled", planId: "basique" });
    assert.equal((await demander(u.id)).statut, 402);
  });
});

describe("POST /api/fiche/programme", () => {
  const cocher = (uid, corps) => appeler(routeProg, "POST", uid, "/api/fiche/programme", corps);

  test("coché, relu au scan suivant avec sa date, puis décoché", async () => {
    const { u, fiche } = await client();
    const corps = { profileId: fiche.id, tache: "description", faite: true };
    assert.equal((await cocher(u.id, corps)).statut, 200);
    const date = (await lire(u.id, fiche.id)).corps.faites.description;
    assert.ok(Date.now() - Date.parse(date) < 60_000);
    await cocher(u.id, corps);
    assert.equal((await lire(u.id, fiche.id)).corps.faites.description, date, "recocher garde la date");
    await cocher(u.id, { ...corps, faite: false });
    assert.deepEqual((await lire(u.id, fiche.id)).corps.faites, {});
  });

  test("refusé sans connexion, pour la fiche d'un autre, pour un point que Google montre", async () => {
    const { repo, u, fiche } = await client();
    const autre = await client("autre@exemple.test");
    const corps = { profileId: fiche.id, tache: "services", faite: true };
    assert.equal((await cocher(null, corps)).statut, 401);
    assert.equal((await cocher(autre.u.id, corps)).statut, 404);
    for (const faux of [{ tache: "telephone" }, { tache: "x".repeat(500) }, { faite: "oui" }, { profileId: 3 }]) {
      assert.equal((await cocher(u.id, { ...corps, ...faux })).statut, 400);
    }
    await repo.majAbonnement({ userId: u.id, statut: "canceled", planId: "basique" });
    assert.equal((await cocher(u.id, corps)).statut, 402);
    assert.deepEqual(await repo.tachesFaites(fiche.id), []);
  });

  test("les demandes d'avis de la semaine, celles de cette fiche seulement", async () => {
    const { repo, fiche, entreprise } = await client();
    const autre = await client("autre@exemple.test");
    for (const [id, statut] of [[fiche.id, "sent"], [fiche.id, "failed"], [autre.fiche.id, "sent"]]) {
      await repo.enregistrerDemandeAvis({ profileId: id, clientPhone: "+41780000000", statut });
    }
    const d = await diag.diagnostiquer(repo, fiche, entreprise);
    const avis = d.programme.flatMap((e) => e.taches).find((t) => t.id === "avis");
    assert.match(avis.preuve, /^1 demande envoyée/);
  });
});

describe("GET /api/fiche/diagnostic", () => {
  test("le propriétaire le lit, sans copie gardée en chemin", async () => {
    const { u, fiche } = await client();
    const r = await lire(u.id, fiche.id);
    assert.equal(r.statut, 200);
    assert.equal(r.corps.nom, "ValTransfer Sion");
    assert.match(r.cache, /no-store/);
  });

  test("refusé sans connexion, pour la fiche d'un autre, ou abonnement arrêté", async () => {
    const { repo, u, fiche } = await client();
    const autre = await client("autre@exemple.test");
    assert.equal((await lire(null, fiche.id)).statut, 401);
    assert.equal((await lire(autre.u.id, fiche.id)).statut, 404);
    assert.equal((await lire(u.id, "")).statut, 404);
    await repo.majAbonnement({ userId: u.id, statut: "canceled", planId: "basique" });
    assert.equal((await lire(u.id, fiche.id)).statut, 402);
    assert.equal(appels.length, 0, "aucun appel facturé pour un refus");
  });

  test("le plafond du jour arrête les appels facturés", async () => {
    const { u, fiche } = await client();
    globalThis.__permis = async (cle) => (assert.equal(cle, `diagnostic:${fiche.id}`), false);
    assert.equal((await lire(u.id, fiche.id)).statut, 429);
    assert.equal(appels.length, 0);
  });

  test("Google en panne : une phrase claire, pas le détail de l'erreur", async (t) => {
    t.mock.method(console, "error", () => {});
    const { u, fiche } = await client();
    pannes = [/places/];
    const r = await lire(u.id, fiche.id);
    assert.equal(r.statut, 502);
    assert.match(r.corps.error, /^Google n'a pas répondu/);
  });
});

describe("Suivre une recherche à la place d'une autre", () => {
  const poster = (uid, corps) => appeler(routeMots, "POST", uid, "/api/mots-cles", corps);
  const suivis = async (c) => (await c.repo.listerMotsClesSuivis(c.fiche.id)).map((m) => m.motCle);

  test("Basique échange sa seule recherche", async () => {
    const c = await client();
    const r = await poster(c.u.id, { profileId: c.fiche.id, motCle: "taxi sion", remplace: "vtc sion" });
    assert.equal(r.statut, 200);
    assert.deepEqual(await suivis(c), ["taxi sion"]);
  });

  test("sans échange valable, le plafond tient et l'ancienne recherche reste", async () => {
    const c = await client();
    for (const remplace of [undefined, null, "", "inconnue sion", "taxi sion"]) {
      const r = await poster(c.u.id, { profileId: c.fiche.id, motCle: "taxi sion", remplace });
      assert.equal(r.statut, 403, String(remplace));
    }
    globalThis.__permis = async () => false;
    const r = await poster(c.u.id, { profileId: c.fiche.id, motCle: "taxi sion", remplace: "vtc sion" });
    assert.equal(r.statut, 429);
    assert.deepEqual(await suivis(c), ["vtc sion"]);
  });
});
