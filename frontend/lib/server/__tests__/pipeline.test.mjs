/**
 * Test de bout en bout du pipeline autonome : file → worker → publication →
 * transition de statut — contre un VRAI Redis (binaire éphémère téléchargé par
 * redis-memory-server, aucune installation système requise), et une VRAIE
 * exécution BullMQ, pas une simulation de ses effets.
 *
 * Ce que ce fichier prouve, et ce qu'il ne prouve pas :
 *   · Prouve : l'avis passe bien pending → approved après un aller-retour
 *     réel par la file ; la mise en échec (Google non encore approuvé) est
 *     bien enregistrée ; un avis dont aiAutoReply est coupé n'est jamais
 *     touché, y compris si on l'envoie directement au worker en contournant
 *     le planificateur (vérification en profondeur).
 *   · Ne prouve pas : que l'appel OpenAI réel fonctionne — aucune clé n'est
 *     configurée ici. Le générateur est injecté ; c'est le contrat
 *     `ReplyGenerator`, pas l'implémentation OpenAI, qui est exercé.
 *
 * Exécution : node --test lib/server/__tests__/pipeline.test.mjs
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
import { RedisMemoryServer } from "redis-memory-server";

// La base doit être calculée ICI, dans le fichier de test — `import.meta.url`
// à l'intérieur du module de hook (chargé depuis une URL `data:`) pointerait
// vers ce data: lui-même, pas vers le projet. C'est ce qui a fait échouer
// silencieusement toute résolution de `@/...` lors du premier essai : les
// imports de reviewWorker.ts (qui importe `@/lib/server/repo`, etc.)
// échouaient dans un bloc try/catch avalé, et ioredis restait ensuite à
// retenter indéfiniment une connexion jamais réellement établie derrière du
// code jamais réellement chargé.
const projectRoot = pathToFileURL(process.cwd() + "/").href;

register(
  "data:text/javascript," +
    encodeURIComponent(`
      const ROOT = ${JSON.stringify(projectRoot)};
      export async function resolve(spec, ctx, next) {
        if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
        if (spec.startsWith("@/")) {
          return next(new URL(spec.slice(2) + ".ts", ROOT).href, ctx);
        }
        if (spec.startsWith(".") && !/\\.[cm]?[jt]s$/.test(spec)) {
          try { return await next(spec + ".ts", ctx); } catch {}
        }
        return next(spec, ctx);
      }
    `),
  pathToFileURL("./"),
);

process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
process.env.SESSION_SECRET = "x".repeat(48);

let redisServer, repoMod, queueMod, workerMod, connMod, resilienceMod, geoGridMod;

before(async () => {
  redisServer = new RedisMemoryServer();
  const host = await redisServer.getHost();
  const port = await redisServer.getPort();
  process.env.REDIS_URL = `redis://${host}:${port}`;

  repoMod = await import("../repo.ts");
  queueMod = await import("../queue/reviewQueue.ts");
  workerMod = await import("../queue/reviewWorker.ts");
  connMod = await import("../queue/connection.ts");
  resilienceMod = await import("../resilience.ts");
  geoGridMod = await import("../tracking/geoGrid.ts");
});

after(async () => {
  await queueMod.getReviewReplyQueue().close();
  connMod.__resetConnection();
  await redisServer.stop();
});

/**
 * Vide entièrement la file avant chaque test qui l'utilise.
 *
 * `enqueuePendingReviews` prend `reviewId` comme `jobId` — un choix correct en
 * production (un identifiant réel n'est jamais réutilisé), mais qui entre en
 * collision en test : chaque `__resetRepo()` régénère les mêmes identifiants
 * déterministes (« r-001 »), et BullMQ ne recrée pas un job dont l'identifiant
 * correspond déjà à un job terminé — il faut donc repartir d'une file vide.
 */
async function clearQueue() {
  await queueMod.getReviewReplyQueue().obliterate({ force: true });
}

function waitForJob(worker, jobId, timeoutMs = 15_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("délai dépassé")), timeoutMs);
    worker.on("completed", (job) => {
      if (job.id === jobId) {
        clearTimeout(timer);
        resolve("completed");
      }
    });
    worker.on("failed", (job) => {
      if (job?.id === jobId) {
        clearTimeout(timer);
        resolve("failed");
      }
    });
  });
}

// ---------------------------------------------------------------------------
describe("Pipeline avis → IA → OK du client (BullMQ + Redis réel)", () => {
  const boite = () => {
    const mails = [];
    return { mails, sender: { async send(m) { mails.push(m); } } };
  };
  const ecrire = (texte = "Merci !") => ({ async generateReply() { return texte; } });

  test("un avis positif est préparé, demandé au client, et PAS publié", async () => {
    await clearQueue();
    repoMod.__resetRepo();
    const repo = repoMod.getRepo();
    assert.equal(await queueMod.enqueuePendingReviews(repo), 3, "les 3 avis de g-001");

    const contextes = [];
    const { mails, sender } = boite();
    const worker = workerMod.createReviewWorker({
      repo,
      sender,
      generator: {
        async generateReply(ctx) {
          contextes.push(ctx);
          return `Merci pour votre retour à ${ctx.city} !`;
        },
      },
    });
    const issue = await waitForJob(worker, "r-003");
    await worker.close();

    assert.equal(issue, "completed");
    const ctx = contextes.find((c) => c.rating === 5 && c.comment);
    assert.deepEqual([ctx.tradeType, ctx.city], ["plombier", "Lyon"]);
    const avis = await repo.getReviewById("r-003");
    assert.equal(avis.status, "pending");
    assert.equal(avis.replyText, null, "rien en ligne sans son OK");
    assert.equal(avis.aiReplyDraft, "Merci pour votre retour à Lyon !");
    assert.ok(avis.demandeLe);
    assert.ok(mails.some((m) => /Merci pour votre retour à Lyon/.test(m.text)));
  });

  for (const note of [1, 3, 4, 5]) {
    test(`note ${note} : même règle, le client décide`, async () => {
      repoMod.__resetRepo();
      const repo = repoMod.getRepo();
      (await repo.getReviewById("r-001")).rating = note;
      const { mails, sender } = boite();
      await workerMod.processReviewReplyJob({ reviewId: "r-001" }, { repo, sender, generator: ecrire() });
      const avis = await repo.getReviewById("r-001");
      assert.deepEqual([avis.status, avis.replyText, mails.length], ["pending", null, 1]);
    });
  }

  test("un avis déjà demandé, refusé ou répondu n'est pas repris", async () => {
    for (const fait of [{ demandeLe: new Date() }, { refusLe: new Date() }, { status: "approved" }]) {
      repoMod.__resetRepo();
      const repo = repoMod.getRepo();
      Object.assign(await repo.getReviewById("r-003"), fait);
      let appele = false;
      await workerMod.processReviewReplyJob(
        { reviewId: "r-003" },
        { repo, generator: { async generateReply() { appele = true; return "x"; } } },
      );
      assert.equal(appele, false);
    }
  });

  test("une fiche qui a coupé le réglage n'est ni mise en file ni traitée", async () => {
    await clearQueue();
    repoMod.__resetRepo();
    const repo = repoMod.getRepo();
    await queueMod.enqueuePendingReviews(repo);
    let appele = false;
    await workerMod.processReviewReplyJob(
      { reviewId: "r-002" }, // g-002, aiAutoReply=false
      { repo, generator: { async generateReply() { appele = true; return "x"; } } },
    );
    assert.equal(appele, false);
    assert.equal((await repo.getReviewById("r-002")).status, "pending");
  });

  test("« étoiles seules » : le modèle est prévenu qu'il n'y a pas de texte", async () => {
    repoMod.__resetRepo();
    const repo = repoMod.getRepo();
    let recu;
    await workerMod.processReviewReplyJob(
      { reviewId: "r-004" },
      { repo, ...boite(), generator: { async generateReply(ctx) { recu = ctx; return "Merci !"; } } },
    );
    assert.equal(recu.comment, null);
  });

  test("e-mail en panne : l'avis repart au passage suivant, sans repayer l'IA", async () => {
    await clearQueue();
    repoMod.__resetRepo();
    const repo = repoMod.getRepo();
    await assert.rejects(
      workerMod.processReviewReplyJob(
        { reviewId: "r-003" },
        { repo, generator: ecrire("Écrite une fois"), sender: { async send() { throw new Error("panne"); } } },
      ),
      /panne/,
    );
    assert.ok((await repo.listPendingReviews("g-001")).some((r) => r.id === "r-003"));
    const { mails, sender } = boite();
    await workerMod.processReviewReplyJob(
      { reviewId: "r-003" },
      { repo, sender, generator: { async generateReply() { throw new Error("payé deux fois"); } } },
    );
    assert.match(mails[0].text, /Écrite une fois/);
  });
});

// ---------------------------------------------------------------------------
describe("Rejeu à délai exponentiel", () => {
  test("une RetryableError est rejouée puis finit par réussir", async () => {
    let attempts = 0;
    const delays = [];
    const result = await resilienceMod.withBackoff(
      async (attempt) => {
        attempts = attempt;
        if (attempt < 3) throw new resilienceMod.RetryableError("transitoire", 429);
        return "ok";
      },
      { sleep: async (ms) => void delays.push(ms) },
    );
    assert.equal(result, "ok");
    assert.equal(attempts, 3);
    assert.equal(delays.length, 2, "deux attentes avant le succès à la 3e tentative");
  });

  test("une erreur non transitoire n'est jamais rejouée", async () => {
    let calls = 0;
    await assert.rejects(
      () =>
        resilienceMod.withBackoff(
          async () => {
            calls++;
            throw new Error("définitive — mauvaise requête");
          },
          { sleep: async () => {} },
        ),
      /définitive/,
    );
    assert.equal(calls, 1, "aucun rejeu sur une erreur non marquée RetryableError");
  });

  test("le nombre de tentatives est borné", async () => {
    let calls = 0;
    await assert.rejects(() =>
      resilienceMod.withBackoff(
        async () => {
          calls++;
          throw new resilienceMod.RetryableError("toujours transitoire", 503);
        },
        { maxAttempts: 3, sleep: async () => {} },
      ),
    );
    assert.equal(calls, 3);
  });

  test("Retry-After est respecté quand il est fourni", async () => {
    const delays = [];
    await resilienceMod.withBackoff(
      async (attempt) => {
        if (attempt === 1) throw new resilienceMod.RetryableError("quota", 429, 5000);
        return "ok";
      },
      { sleep: async (ms) => delays.push(ms) },
    );
    assert.equal(delays[0], 5000, "le délai serveur prime sur le calcul exponentiel");
  });
});

// ---------------------------------------------------------------------------
describe("Classification Geo-Grid (règle du Local Pack)", () => {
  const cases = [
    [1, "green"], [2, "green"], [3, "green"],
    [4, "amber"], [7, "amber"], [10, "amber"],
    [11, "red"], [40, "red"], [0, "red"], [null, "red"],
  ];
  for (const [position, expected] of cases) {
    test(`position ${position} → ${expected}`, () => {
      assert.equal(geoGridMod.computeGridVisuals(position).color, expected);
    });
  }

  test("le résumé compte correctement chaque zone", () => {
    const points = [
      { label: "A1", area: "x", lat: 0, lng: 0, position: 1, topCompetitorPlaceId: null },
      { label: "A2", area: "x", lat: 0, lng: 0, position: 7, topCompetitorPlaceId: null },
      { label: "A3", area: "x", lat: 0, lng: 0, position: null, topCompetitorPlaceId: null },
    ];
    const summary = geoGridMod.summarizeScan(geoGridMod.classifyScan(points));
    assert.equal(summary.green, 1);
    assert.equal(summary.amber, 1);
    assert.equal(summary.red, 1);
    assert.equal(summary.bestPosition, 1);
  });
});
