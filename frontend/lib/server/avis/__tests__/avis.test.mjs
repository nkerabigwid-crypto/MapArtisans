/**
 * Répondre aux avis sans l'accès automatique de Google : rien ne part sans le OK
 * du client, bon avis comme mauvais.
 */
import { register } from "node:module";
import { pathToFileURL } from "node:url";
import { test, before, beforeEach, describe } from "node:test";
import assert from "node:assert/strict";

process.env.SESSION_SECRET ??= "secret-de-test-de-plus-de-trente-deux-caracteres";
Object.assign(process.env, {
  FACTURATION_RAISON_SOCIALE: "Test",
  FACTURATION_ADRESSE: "Rue 1|1950 Sion",
  FACTURATION_EMAIL: "nous@exemple.test",
});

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

let repoMod, rep, jeton, mail, politique, openai, plans;
before(async () => {
  repoMod = await import("../../repo.ts");
  rep = await import("../reponse.ts");
  jeton = await import("../jeton.ts");
  mail = await import("../email.ts");
  politique = await import("../../reviewPolicy.ts");
  openai = await import("../../ai/openai.ts");
  plans = await import("../../../data.ts");
});
beforeEach(async () => {
  repoMod.__resetRepo();
  // Le dépôt de test se remplit à la première lecture : une seule, avant tout.
  await repoMod.getRepo().getReviewById("r-001");
});

const generateur = { async generateReply(c) { return `Merci ${c.reviewerName ?? ""}, note ${c.rating}.`; } };
function boite(panne = false) {
  const mails = [];
  return { mails, sender: { async send(m) { if (panne) throw new Error("panne"); mails.push(m); } } };
}
const saisi = (p = {}) => ({ auteur: "Marie", note: 5, texte: "Parfait", ...p });
async function avis(p) {
  const repo = repoMod.getRepo();
  const r = await rep.preparerReponse(repo, "g-001", saisi(p), { generateur });
  return { repo, avis: r.avis };
}

describe("Le OK du client", () => {
  for (const note of [5, 1]) {
    test(`un avis ${note}/5 attend son OK avant d'être à publier`, async () => {
      const { repo, avis: a } = await avis({ note });
      const { mails, sender } = boite();
      await rep.demanderAccord(repo, a, { sender });
      assert.equal(mails.length, 1);
      assert.match(mails[0].text, /sans votre OK/);
      assert.equal(politique.etapeAvis(await repo.getReviewById(a.id)), "a_valider");

      const r = await rep.enregistrerDecision(repo, a, { accord: true, texte: " Mon texte à moi. " }, { sender });
      assert.deepEqual(r, { ok: true, envoyee: false });
      const apres = await repo.getReviewById(a.id);
      assert.equal(politique.etapeAvis(apres), "a_publier");
      assert.equal(apres.aiReplyDraft, "Mon texte à moi.");
      assert.equal(apres.replyText, null, "accepté n'est pas en ligne");
      assert.deepEqual([mails[1].to, /Mon texte à moi/.test(mails[1].text)], ["nous@exemple.test", true]);

      await repo.saveReviewReply(a.id, apres.aiReplyDraft);
      assert.equal(politique.etapeAvis(await repo.getReviewById(a.id)), "en_ligne");
      assert.equal((await repo.listerAvisSuivis()).length, 0);
    });
  }

  test("un texte accepté ne change plus", async () => {
    const { repo, avis: a } = await avis();
    const { mails, sender } = boite();
    await rep.enregistrerDecision(repo, a, { accord: true, texte: "Premier." }, { sender });
    const deux = await rep.enregistrerDecision(repo, a, { accord: true, texte: "Second." }, { sender });
    const refus = await rep.enregistrerDecision(repo, a, { accord: false }, { sender });
    assert.deepEqual([deux.ok, refus.ok], [false, false]);
    assert.equal((await repo.getReviewById(a.id)).aiReplyDraft, "Premier.");
    assert.equal(mails.length, 1, "nous ne sommes prévenus qu'une fois");
  });

  test("il refuse, puis change d'idée", async () => {
    const { repo, avis: a } = await avis({ note: 2 });
    const { mails, sender } = boite();
    await rep.demanderAccord(repo, a, { sender });
    await rep.enregistrerDecision(repo, a, { accord: false }, { sender });
    assert.equal(politique.etapeAvis(await repo.getReviewById(a.id)), "sans_reponse");
    assert.equal((await repo.listerAvisSuivis()).length, 0);
    assert.equal(mails.length, 1, "un refus ne nous écrit pas");
    assert.equal((await rep.enregistrerDecision(repo, a, { accord: true }, { sender })).ok, true);
    assert.equal((await repo.listerAvisSuivis()).length, 1);
  });

  test("une réponse vidée n'est pas un accord", async () => {
    const { repo, avis: a } = await avis();
    assert.equal((await rep.enregistrerDecision(repo, a, { accord: true, texte: "  " })).ok, false);
    assert.equal(politique.etapeAvis(await repo.getReviewById(a.id)), "a_valider");
  });

  test("notre e-mail en panne ne perd pas l'accord", async () => {
    const { repo, avis: a } = await avis();
    const r = await rep.enregistrerDecision(repo, a, { accord: true }, boite(true));
    assert.equal(r.ok, true);
    assert.equal((await repo.listerAvisSuivis()).length, 1);
  });
});

describe("Saisie", () => {
  test("le même avis saisi deux fois ne donne qu'une réponse", async () => {
    const { repo } = await avis();
    const r = await rep.preparerReponse(repo, "g-001", saisi(), { generateur });
    assert.deepEqual(r, { ok: false, raison: "deja-saisi" });
    assert.equal((await rep.preparerReponse(repo, "inconnue", saisi(), { generateur })).raison, "fiche-introuvable");
  });

  test("la note est obligatoire, le texte non", () => {
    for (const note of [undefined, "", 0, 6, "4.5", "x"]) assert.equal(rep.lireAvisSaisi({ note }), null, String(note));
    assert.deepEqual(rep.lireAvisSaisi({ note: "4", auteur: " ", texte: "" }), { note: 4, auteur: null, texte: null });
  });

  test("le traitement automatique ne touche pas un avis saisi à la main", async () => {
    // Il n'a pas d'identifiant Google : publier sa réponse échouerait à chaque fois.
    const { repo, avis: a } = await avis();
    assert.ok((await repo.listReviewsForProfile("g-001")).some((r) => r.id === a.id));
    assert.ok(!(await repo.listPendingReviews("g-001")).some((r) => r.id === a.id));
  });
});

describe("Lien de l'e-mail", () => {
  test("il n'ouvre que son avis", () => {
    const id = "3f0c1c1e-0000-4000-8000-000000000001";
    const j = jeton.jetonAvis(id);
    assert.equal(jeton.lireJetonAvis(j), id);
    const autre = "3f0c1c1e-0000-4000-8000-000000000002";
    for (const faux of [j.replace(id, autre), j.slice(0, -1) + (j.endsWith("A") ? "B" : "A"), id, "", null, {}]) {
      assert.equal(jeton.lireJetonAvis(faux), null);
    }
  });

  test("un avis hostile ne peut pas glisser de lien dans l'e-mail", () => {
    const m = mail.composeEmailAccord({
      to: "a@exemple.test", lien: "https://x.test/avis/1", businessName: "<b>X</b>", rating: 1,
      reviewerName: "<img src=x>", comment: '<a href="https://pirate.test">ici</a>', reponse: "Merci <3",
    });
    assert.doesNotMatch(m.html, /<img|<a href="https:\/\/pirate|<b>X/);
    assert.match(m.subject, /avis 1 étoile$/);
  });
});

describe("La réponse écrite", () => {
  test("dans la langue de l'avis", () => {
    for (const rating of [1, 5]) {
      const { system } = openai.buildPrompt({
        businessName: "X", city: "Sion", tradeType: "taxi", reviewerName: "Tom", comment: "Great!", rating,
      });
      assert.match(system, /LANGUE DE L'AVIS/);
    }
  });

  test("la formule Basique l'annonce avec le OK du client", () => {
    const basique = plans.PLANS.find((p) => p.id === "basique").features.join("\n");
    assert.match(basique, /Chaque avis reçoit sa réponse, bon ou mauvais.*vous dites OK/);
  });
});
