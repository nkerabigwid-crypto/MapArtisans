/**
 * Compte Google connecté : lire les avis, publier après le OK, et s'arrêter quand
 * Google ou le client nous retire l'accès.
 */
import { test, describe, before, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
import { randomBytes } from "node:crypto";

register(
  "data:text/javascript," +
    encodeURIComponent(`
      const ROOT = ${JSON.stringify(pathToFileURL(process.cwd() + "/").href)};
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
Object.assign(process.env, {
  TOKEN_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  SESSION_SECRET: "secret-de-test-de-plus-de-trente-deux-caracteres",
  GOOGLE_CLIENT_ID: "client",
  GOOGLE_CLIENT_SECRET: "secret",
  GOOGLE_REDIRECT_URI: "https://exemple.test/retour",
  FACTURATION_RAISON_SOCIALE: "Test",
  FACTURATION_ADRESSE: "Rue 1|1950 Sion",
  FACTURATION_EMAIL: "nous@exemple.test",
});

let R, avis, acces, lecture, stats, etab, oauth, reponse, crypto;
before(async () => {
  R = await import("../../repo.ts");
  avis = await import("../avis.ts");
  acces = await import("../acces.ts");
  lecture = await import("../lecture.ts");
  stats = await import("../statistiques.ts");
  etab = await import("../etablissements.ts");
  oauth = await import("../oauth.ts");
  reponse = await import("../../avis/reponse.ts");
  crypto = await import("../../crypto.ts");
});

const LIEU = "accounts/1/locations/2";
const JOUR = 86_400_000;
const nom = (id) => `${LIEU}/reviews/${id}`;
const brut = (id, p = {}) => ({
  name: nom(id),
  reviewer: { displayName: "Marie" },
  starRating: "FIVE",
  comment: "Parfait",
  createTime: new Date().toISOString(),
  ...p,
});

/** Un Google de test : ses avis, ce qu'on lui a envoyé, et ses refus. */
function google(p = {}) {
  const g = { avis: [], envois: [], jetons: 0, rendus: 0, etat: "APPROVED", ...p };
  g.fetchImpl = async (url, init = {}) => {
    const json = (corps, status = 200) => new Response(JSON.stringify(corps), { status });
    if (url.endsWith("/revoke")) return (g.rendus++, json({}));
    if (url.includes("oauth2.googleapis.com/token")) {
      g.jetons++;
      return g.coupe ? json({ error: "invalid_grant" }, 400) : json({ access_token: "j", expires_in: 3600 });
    }
    if (g.panne) return json({ error: "panne" }, g.panne);
    if (init.method === "PUT") {
      g.envois.push([url.split("/v4/")[1], JSON.parse(init.body).comment]);
      return json({ comment: "x", reviewReplyState: g.etat });
    }
    const page = Number(new URL(url).searchParams.get("pageToken") ?? 0);
    return json({
      reviews: g.avis.slice(page, page + 50),
      ...(g.avis.length > page + 50 && { nextPageToken: String(page + 50) }),
    });
  };
  g.attente = { maxAttempts: 2, sleep: async () => {} };
  return g;
}

let repo;
beforeEach(async () => {
  R.__resetRepo();
  repo = R.getRepo();
  await repo.getReviewById("r-001");
  await repo.relierFicheGoogle({
    profileId: "g-001",
    compte: "accounts/1",
    locationId: "locations/2",
    // Un jeton différent à chaque fois : celui d'un autre essai n'est pas repris.
    refreshTokenEnc: await crypto.encryptToken(`r-${Math.random()}`),
  });
});
const lus = async () =>
  (await repo.listReviewsForProfile("g-001", 1000)).filter((r) => avis.deGoogle(r));

describe("Lire", () => {
  test("toutes les pages, et chaque avis une seule fois après deux lectures", async () => {
    const g = google({ avis: Array.from({ length: 120 }, (_, i) => brut(`a${i}`)) });
    await lecture.lireUneFiche(repo, "g-001", g);
    await lecture.lireUneFiche(repo, "g-001", g);
    assert.equal((await lus()).length, 120);
    assert.equal(g.jetons, 1, "le jeton d'une heure est réutilisé");
    assert.ok((await repo.getProfileById("g-001")).googleAvisLusLe);
  });

  test("les mots du client, pas la traduction de Google", () => {
    assert.equal(avis.texteOriginal("Sehr gut\n\n(Translated by Google)\nVery good"), "Sehr gut");
    assert.equal(avis.texteOriginal("(Translated by Google) Very good\n\n(Original)\nSehr gut"), "Sehr gut");
    assert.equal(avis.texteOriginal("  Merci  "), "Merci");
    assert.equal(avis.texteOriginal(undefined), null);
  });

  test("un avis déjà répondu est « en ligne », un ancien avis ne déclenche pas d'e-mail", async () => {
    const vieux = new Date(Date.now() - 60 * JOUR).toISOString();
    const g = google({
      avis: [
        brut("repondu", { reviewReply: { comment: "Merci Marie", reviewReplyState: "APPROVED" } }),
        brut("vieux", { createTime: vieux }),
        brut("neuf"),
      ],
    });
    await lecture.lireUneFiche(repo, "g-001", g);
    const par = Object.fromEntries((await lus()).map((r) => [r.googleReviewId, r]));
    assert.deepEqual([par[nom("repondu")].status, par[nom("repondu")].replyText], ["approved", "Merci Marie"]);
    const aPreparer = (await repo.listPendingReviews("g-001")).map((r) => r.googleReviewId);
    assert.ok(aPreparer.includes(nom("neuf")));
    assert.ok(!aPreparer.includes(nom("vieux")));
    assert.ok(!aPreparer.includes(nom("repondu")));
  });

  test("un avis collé à la main avant la connexion n'apparaît pas deux fois", async () => {
    const r = await reponse.preparerReponse(
      repo, "g-001", { auteur: "Marie D.", note: 5, texte: "Parfait" },
      { generateur: { async generateReply() { return "Merci"; } } },
    );
    await lecture.lireUneFiche(repo, "g-001", google({ avis: [brut("a")] }));
    const a = await repo.getReviewById(r.avis.id);
    assert.deepEqual([a.googleReviewId, a.aiReplyDraft], [nom("a"), "Merci"]);
    assert.equal((await lus()).length, 1);
  });

  test("lecture incomplète : aucun avis n'est déclaré disparu", async () => {
    await lecture.lireUneFiche(repo, "g-001", google({ avis: [brut("a"), brut("b")] }));
    const f = avis.fusionner(await lus(), [], false, LIEU);
    assert.deepEqual([f.disparus, f.perimes], [[], []]);
  });

  test("un avis plus relu depuis trente jours est effacé", async () => {
    await lecture.lireUneFiche(repo, "g-001", google({ avis: [brut("a")] }));
    assert.equal(await repo.effacerAvisNonRelus(new Date(Date.now() - JOUR)), 0);
    assert.equal(await repo.effacerAvisNonRelus(new Date(Date.now() + JOUR)), 1);
    assert.ok(await repo.getReviewById("r-001"), "les autres avis restent");
  });

  test("un client en panne ne prive pas les autres, et n'est pas relu en boucle", async () => {
    const g = google({ panne: 500 });
    assert.deepEqual(await lecture.lireAvisDus(repo, g), { lues: 0, echecs: 1 });
    assert.deepEqual(await lecture.lireAvisDus(repo, g), { lues: 0, echecs: 0 });
  });
});

describe("Un avis disparaît de Google", () => {
  const HEURE = 3_600_000;
  let mails, sender;
  beforeEach(() => {
    mock.timers.enable({ apis: ["Date"], now: Date.UTC(2027, 0, 2, 12) });
    mails = [];
    sender = { async send(m) { mails.push(m); } };
  });
  afterEach(() => mock.timers.reset());
  const lire = (g) => lecture.lireUneFiche(repo, "g-001", { ...g, fetchImpl: g.fetchImpl, sender });
  const disparus = () => repo.listerAvisDisparus("g-001");

  test("gardé, hors de la liste, et annoncé une seule fois après un jour d'absence", async () => {
    const g = google({ avis: [brut("a", { comment: "Parfait <3" }), brut("b")] });
    await lire(g);
    g.avis.shift();
    await lire(g);
    assert.deepEqual((await lus()).map((r) => r.googleReviewId), [nom("b")]);
    assert.deepEqual((await disparus()).map((r) => r.comment), ["Parfait <3"]);

    mock.timers.tick(23 * HEURE);
    await lire(g);
    assert.equal(mails.length, 0, "pas avant un jour entier");
    mock.timers.tick(HEURE);
    await lire(g);
    mock.timers.tick(HEURE);
    await lire(g);
    assert.equal(mails.length, 1);
    assert.equal(mails[0].to, (await repo.findUserById((await repo.getCompanyForProfile("g-001")).userId)).email);
    assert.match(mails[0].subject, /^Un avis 5 étoiles a disparu/);
    assert.match(mails[0].text, /★★★★★ Marie, le 2 janvier 2027 : « Parfait <3 »/);
    assert.match(mails[0].html, /Parfait &lt;3/);
  });

  test("Google le remet avant un jour : rien n'est dit, et la réponse préparée est gardée", async () => {
    const g = google({ avis: [brut("a")] });
    await lire(g);
    const [a] = await lus();
    await repo.saveReviewDraft(a.id, "Merci Marie");
    const remis = g.avis;
    g.avis = [];
    await lire(g);
    g.avis = remis;
    mock.timers.tick(30 * HEURE);
    await lire(g);
    assert.deepEqual([mails.length, (await disparus()).length], [0, 0]);
    assert.equal((await repo.getReviewById(a.id)).aiReplyDraft, "Merci Marie");
  });

  test("remis puis retiré à nouveau : il est annoncé à nouveau", async () => {
    const g = google({ avis: [brut("a")] });
    const remis = g.avis;
    for (let n = 1; n <= 2; n++) {
      g.avis = remis;
      await lire(g);
      g.avis = [];
      await lire(g);
      mock.timers.tick(24 * HEURE);
      await lire(g);
      assert.equal(mails.length, n);
    }
  });

  test("plusieurs à la fois : un seul e-mail", async () => {
    const g = google({ avis: Array.from({ length: 12 }, (_, i) => brut(`a${i}`)) });
    await lire(g);
    g.avis = [];
    await lire(g);
    mock.timers.tick(24 * HEURE);
    await lire(g);
    assert.equal(mails.length, 1);
    assert.match(mails[0].subject, /^12 avis ont disparu/);
    assert.match(mails[0].text, /Et 2 de plus/);
  });

  test("un mauvais avis disparu : rien à faire, et pas de conseil hors sujet", async () => {
    const g = google({ avis: [brut("a", { starRating: "ONE" })] });
    await lire(g);
    g.avis = [];
    await lire(g);
    mock.timers.tick(24 * HEURE);
    await lire(g);
    assert.match(mails[0].subject, /^Un avis 1 étoile a disparu/);
    assert.match(mails[0].text, /rien à faire/);
    assert.doesNotMatch(mails[0].text, /assistance/);
  });

  test("e-mail en panne : la lecture compte quand même, et il repart à la suivante", async () => {
    const g = google({ avis: [brut("a")] });
    await lire(g);
    g.avis = [];
    await lire(g);
    mock.timers.tick(24 * HEURE);
    const bon = sender.send;
    sender.send = async () => { throw new Error("panne"); };
    assert.equal(await lire(g), true);
    sender.send = bon;
    await lire(g);
    assert.equal(mails.length, 1);
  });

  test("la réponse acceptée ne part plus, et le client ne peut plus répondre", async () => {
    const g = google({ avis: [brut("a"), brut("b")] });
    await lire(g);
    const [a, b] = await lus();
    for (const x of [a, b]) await repo.saveReviewDraft(x.id, "Merci");
    await repo.deciderReponse(a.id, { accord: true });
    await repo.noterDemandeAccord(b.id);
    g.avis = [];
    await lire(g);
    assert.equal(await lecture.publierEnAttente(repo, g), 0);
    assert.equal(await lecture.publierReponse(repo, a, g), false);
    assert.equal(await repo.deciderReponse(b.id, { accord: true }), false);
    const r = await reponse.enregistrerDecision(repo, await repo.getReviewById(b.id), { accord: true });
    assert.match(r.raison, /plus sur Google/);
    assert.deepEqual(g.envois, []);
    const siens = [a.id, b.id];
    assert.ok(!(await repo.listerAvisSuivis()).some((x) => siens.includes(x.id)));
    assert.ok(!(await repo.listPendingReviews("g-001")).some((x) => siens.includes(x.id)));
  });

  test("effacé au bout de trente jours, même si la fiche est toujours lue", async () => {
    const g = google({ avis: [brut("a"), brut("b")] });
    await lire(g);
    g.avis.shift();
    await lire(g);
    for (let j = 0; j < 30; j++) {
      mock.timers.tick(JOUR);
      await lecture.lireAvisDus(repo, { ...g, sender });
    }
    assert.equal((await disparus()).length, 0);
    assert.deepEqual((await lus()).map((r) => r.googleReviewId), [nom("b")]);
  });

  test("relié par un autre compte Google : aucun avis n'est annoncé disparu", async () => {
    const g = google({ avis: [brut("a")] });
    await lire(g);
    await repo.relierFicheGoogle({
      profileId: "g-001", compte: "accounts/7", locationId: "locations/2",
      refreshTokenEnc: await crypto.encryptToken(`r-${Math.random()}`),
    });
    g.avis = [{ ...brut("a"), name: "accounts/7/locations/2/reviews/a" }];
    await lire(g);
    assert.deepEqual([(await disparus()).length, (await lus()).length], [0, 1]);
  });
});

describe("Publier", () => {
  async function pret(g) {
    await lecture.lireUneFiche(repo, "g-001", g);
    const a = (await lus())[0];
    await repo.saveReviewDraft(a.id, "Merci Marie");
    await repo.noterDemandeAccord(a.id);
    return repo.getReviewById(a.id);
  }
  const publier = (g) => (r, a) => lecture.publierReponse(r, a, g);

  test("sans son OK, rien ne part, même appelé directement", async () => {
    const g = google({ avis: [brut("a", { starRating: "ONE" })] });
    const a = await pret(g);
    assert.equal(await lecture.publierReponse(repo, { ...a, accordLe: new Date() }, g), false);
    assert.equal(await lecture.publierEnAttente(repo, g), 0);
    assert.deepEqual(g.envois, []);
  });

  test("à son OK, c'est SON texte qui part, une fois", async () => {
    const g = google({ avis: [brut("a")] });
    const a = await pret(g);
    const mails = [];
    const r = await reponse.enregistrerDecision(
      repo, a, { accord: true, texte: "Mes mots" },
      { publier: publier(g), sender: { async send(m) { mails.push(m); } } },
    );
    assert.deepEqual(r, { ok: true, envoyee: true });
    assert.deepEqual(g.envois, [[`${nom("a")}/reply`, "Mes mots"]]);
    assert.equal(mails.length, 0, "plus rien à coller à la main");
    assert.equal((await repo.getReviewById(a.id)).status, "approved");
    assert.equal(await lecture.publierEnAttente(repo, g), 0);
  });

  test("Google en panne : le OK reste, nous sommes prévenus, et le passage suivant publie", async () => {
    const g = google({ avis: [brut("a")] });
    const a = await pret(g);
    g.panne = 503;
    const mails = [];
    const r = await reponse.enregistrerDecision(
      repo, a, { accord: true },
      { publier: publier(g), sender: { async send(m) { mails.push(m); } } },
    );
    assert.deepEqual([r, mails.length], [{ ok: true, envoyee: false }, 1]);
    g.panne = null;
    assert.equal(await lecture.publierEnAttente(repo, g), 1);
    assert.equal((await repo.getReviewById(a.id)).status, "approved");
  });

  test("Google relit : « bientôt en ligne », puis en ligne à la lecture suivante", async () => {
    const g = google({ avis: [brut("a")], etat: "PENDING" });
    const a = await pret(g);
    await reponse.enregistrerDecision(repo, a, { accord: true }, { publier: publier(g) });
    let r = await repo.getReviewById(a.id);
    assert.deepEqual([r.status, Boolean(r.envoyeeLe)], ["pending", true]);
    await lecture.lireUneFiche(repo, "g-001", g); // Google ne la montre pas encore
    r = await repo.getReviewById(a.id);
    assert.ok(r.accordLe && r.envoyeeLe, "pas redemandée au client entre-temps");
    g.avis[0].reviewReply = { comment: "Merci Marie", reviewReplyState: "APPROVED" };
    await lecture.lireUneFiche(repo, "g-001", g);
    assert.equal((await repo.getReviewById(a.id)).status, "approved");
  });

  test("Google refuse le texte : le client le sait et peut le changer", async () => {
    const g = google({ avis: [brut("a")], etat: "REJECTED" });
    const a = await pret(g);
    const r = await reponse.enregistrerDecision(repo, a, { accord: true }, { publier: publier(g) });
    assert.equal(r.ok, false);
    assert.match(r.raison, /pas accepté/);
    g.etat = "APPROVED";
    const encore = await reponse.enregistrerDecision(
      repo, await repo.getReviewById(a.id), { accord: true, texte: "Merci." }, { publier: publier(g) },
    );
    assert.deepEqual(encore, { ok: true, envoyee: true });
    assert.equal((await repo.getReviewById(a.id)).refuseeGoogleLe, null);
  });

  test("le client réécrit son avis : le OK donné sur l'ancien ne vaut plus", async () => {
    const g = google({ avis: [brut("a")] });
    const a = await pret(g);
    await repo.deciderReponse(a.id, { accord: true });
    g.avis = [brut("a", { starRating: "ONE", comment: "Finalement déçu" })];
    await lecture.lireUneFiche(repo, "g-001", g);
    assert.equal(await lecture.publierEnAttente(repo, g), 0);
    const r = await repo.getReviewById(a.id);
    assert.deepEqual([r.rating, r.accordLe, r.aiReplyDraft], [1, null, null]);
  });

  test("il retire sa réponse sur Google : nous ne la remettons pas", async () => {
    const g = google({ avis: [brut("a", { reviewReply: { comment: "Merci" } })] });
    await lecture.lireUneFiche(repo, "g-001", g);
    g.avis = [brut("a")];
    await lecture.lireUneFiche(repo, "g-001", g);
    const [r] = await lus();
    assert.deepEqual([r.status, r.accordLe, Boolean(r.refusLe)], ["pending", null, true]);
    assert.ok(!(await repo.listPendingReviews("g-001")).some((x) => x.id === r.id));
  });

  test("une réponse trop longue pour Google est refusée avant l'accord", async () => {
    const a = await pret(google({ avis: [brut("a")] }));
    // 3000 caractères, mais 6000 octets : Google compte en octets.
    const r = await reponse.enregistrerDecision(repo, a, { accord: true, texte: "é".repeat(3000) });
    assert.match(r.raison, /trop longue/);
  });
});

describe("Accès retiré", () => {
  test("coupé par Google : noté une fois, plus aucun appel", async () => {
    const g = google({ coupe: true });
    assert.equal(await lecture.lireUneFiche(repo, "g-001", g), false);
    assert.ok((await repo.getProfileById("g-001")).googleCoupeLe);
    assert.equal(await acces.ouvrirAcces(repo, "g-001", g), null);
    assert.equal(g.jetons, 1);
    assert.deepEqual(await repo.reserverLecturesGoogle(new Date(), 10), []);
  });

  test("déconnecté par le client : accès rendu, avis lus effacés, les autres gardés", async () => {
    const g = google({ avis: [brut("a")] });
    await lecture.lireUneFiche(repo, "g-001", g);
    await acces.rendreAcces(repo, "g-001", g);
    assert.equal(g.rendus, 1);
    assert.equal((await lus()).length, 0);
    assert.ok(await repo.getReviewById("r-001"));
    assert.equal((await repo.getConnexionGoogle("g-001")).refreshTokenEnc, null);
    const suivant = { profileId: "g-002", compte: "accounts/9", locationId: "locations/2", refreshTokenEnc: "x" };
    assert.equal(await repo.relierFicheGoogle(suivant), true, "libre pour un nouveau patron");
  });

  test("un établissement relié par un client ne passe pas à un autre", async () => {
    const pris = await repo.relierFicheGoogle({
      profileId: "g-002", compte: "accounts/9", locationId: "locations/2", refreshTokenEnc: "x",
    });
    assert.equal(pris, false);
  });
});

describe("Choisir la bonne fiche", () => {
  const e = (placeId, businessName) => ({ placeId, businessName });
  test("celle qu'il suit, jamais la première venue", () => {
    const t = [e("A", "ValTransfer Genève"), e("B", "ValTransfer Sion")];
    assert.equal(etab.trouverFiche(t, { placeId: "B", businessName: "x" }), t[1]);
    assert.equal(etab.trouverFiche(t, { placeId: "Z", businessName: "valtransfer  geneve" }), t[0]);
    assert.equal(etab.trouverFiche(t, { placeId: "Z", businessName: "Autre" }), null);
    const doubles = [e("A", "Taxi"), e("B", "Taxi")];
    assert.equal(etab.trouverFiche(doubles, { placeId: "Z", businessName: "Taxi" }), null);
  });

  test("pendant l'essai, seuls les comptes choisis voient le bouton", () => {
    const env = (v) => ({ ...process.env, GOOGLE_ACCES_ACCORDE: v });
    assert.deepEqual(
      ["", "deo@x.ch, B@x.ch", "1"].map((v) =>
        ["b@x.ch", "client@x.ch", "x.ch", null].map((m) => oauth.googleOuvert(m, env(v)))),
      [[false, false, false, false], [true, false, false, false], [true, true, true, true]],
    );
  });
});

describe("Chiffres", () => {
  const serie = (dailyMetric, valeurs) => ({
    dailyMetric,
    timeSeries: {
      datedValues: valeurs.map(([iso, value]) => {
        const [year, month, day] = iso.split("-").map(Number);
        return { date: { year, month, day }, ...(value && { value: String(value) }) };
      }),
    },
  });

  test("28 jours, comparés aux 28 d'avant, calés sur le dernier jour compté", () => {
    const s = stats.resumer([
      serie("CALL_CLICKS", [["2026-11-20", 2], ["2026-12-02", 3], ["2026-12-29", 4], ["2026-12-31", 0]]),
      serie("BUSINESS_IMPRESSIONS_MOBILE_MAPS", [["2026-12-10", 50]]),
      serie("BUSINESS_IMPRESSIONS_DESKTOP_SEARCH", [["2026-12-11", 7]]),
    ]);
    assert.deepEqual([s.du, s.au], ["2026-12-02", "2026-12-29"]);
    assert.deepEqual(s.mesures.appels, { total: 7, avant: 2 });
    assert.deepEqual(s.mesures.vues, { total: 57, avant: 0 });
    assert.deepEqual(s.mesures.site, { total: 0, avant: 0 });
  });

  test("rien compté : on le dit, on n'affiche pas un zéro", () => {
    assert.equal(stats.resumer([serie("CALL_CLICKS", [["2026-12-29", 0]])]), null);
  });

  test("la demande porte les dates et toutes les mesures", async () => {
    let vue;
    await stats.lireStatistiques(
      { jeton: "j", locationId: "locations/2" },
      {
        maintenant: Date.UTC(2027, 0, 1, 12),
        fetchImpl: async (u) => ((vue = new URL(u)), new Response("{}")),
      },
    );
    assert.equal(vue.pathname, "/v1/locations/2:fetchMultiDailyMetricsTimeSeries");
    assert.equal(vue.searchParams.getAll("dailyMetrics").length, 7);
    assert.equal(vue.searchParams.get("dailyRange.end_date.day"), "31");
    assert.equal(vue.searchParams.get("dailyRange.end_date.year"), "2026");
  });
});
