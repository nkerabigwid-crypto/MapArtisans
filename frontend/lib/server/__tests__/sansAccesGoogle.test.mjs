/**
 * Ce que MapArtisans fait SANS l'accord de Google : rattacher une fiche par son
 * nom, demander des avis, suivre la position, préparer des publications.
 *
 * Aucun SMS, aucun e-mail, aucun appel facturé : chaque service est remplacé.
 */
import { register } from "node:module";
import { pathToFileURL } from "node:url";
import { test, before, beforeEach, describe } from "node:test";
import assert from "node:assert/strict";

process.env.TOKEN_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");

register(
  "data:text/javascript," +
    encodeURIComponent(`
      const ROOT = new URL("../../../", ${JSON.stringify(import.meta.url)});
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

let repoMod, numero, avis, ratt, suivi, ia, suiviIa, conseil, hebdo, tdb;
before(async () => {
  repoMod = await import("../repo.ts");
  numero = await import("../sms/numero.ts");
  avis = await import("../sms/avisAutomatique.ts");
  ratt = await import("../google/rattachement.ts");
  suivi = await import("../tracking/suivi.ts");
  ia = await import("../tracking/visibiliteIa.ts");
  suiviIa = await import("../tracking/suiviVisibiliteIa.ts");
  conseil = await import("../../conseilFormule.ts");
  hebdo = await import("../publications/hebdo.ts");
  tdb = await import("../tableauDeBord.ts");
});
beforeEach(() => repoMod.__resetRepo());

// Mardi 12 janvier 2027, 10 h en Suisse.
const MARDI_10H = new Date("2027-01-12T09:00:00Z");
const heures = (d, n) => new Date(d.getTime() + n * 3600e3);

const resoudre = async () => ({
  placeId: "ChIJtest", nom: "Plomberie Test", adresse: "Rue 1, Sion", latitude: 46.23, longitude: 7.36,
});

async function compte(email = "a@exemple.test") {
  const repo = repoMod.getRepo();
  const u = await repo.createUser(email, "mot-de-passe-long-12");
  await repo.createCompany({ userId: u.id, companyName: "Test", tradeType: "plombier", country: "CH" });
  return { repo, u, c: await repo.findCompanyForUser(u.id) };
}
async function avecFiche(email) {
  const k = await compte(email);
  const p = await ratt.proposerFiche(k.c, { nom: "Test", ville: "Sion" }, { resoudre });
  return { ...k, fiche: await ratt.rattacherFiche(k.repo, k.c, p.jeton, "plombier sion") };
}
function boite() {
  const envois = [];
  return { envois, sender: { async send(to, body) { envois.push({ to, body }); } } };
}

describe("Numéros tels qu'on les tape", () => {
  test("les écritures courantes donnent le même numéro", () => {
    for (const s of ["079 123 45 67", "0791234567", "+41 79 123 45 67", "0041791234567", "+41 (0)79 123 45 67"]) {
      assert.equal(numero.normaliserNumero(s, "CH"), "+41791234567", s);
    }
    assert.equal(numero.normaliserNumero("06 12 34 56 78", "FR"), "+33612345678");
  });

  test("un numéro douteux est refusé, jamais deviné", () => {
    // Deviner enverrait un SMS à un inconnu.
    for (const s of ["", "79 123 45 67", "bonjour", "12"]) {
      assert.equal(numero.normaliserNumero(s, "CH"), null, s);
    }
  });

  test("une liste collée garde le nom, et signale la ligne illisible", () => {
    const l = numero.lireClients("Marie Dupont 079 123 45 67\n\n+41 78 000 00 01, Paul\nJean sans numéro", "CH");
    assert.deepEqual(l.map((x) => [x.nom, x.numero]), [
      ["Marie Dupont", "+41791234567"], ["Paul", "+41780000001"], [null, null],
    ]);
    assert.equal(l[2].ligne, "Jean sans numéro");
  });
});

describe("Demande d'avis automatique", () => {
  test("part deux heures après, jamais le soir ni le dimanche", () => {
    assert.deepEqual(avis.prochainEnvoi(MARDI_10H), heures(MARDI_10H, 2));
    // Mardi 18 h : 20 h est trop tard, donc mercredi 9 h.
    assert.equal(avis.prochainEnvoi(heures(MARDI_10H, 8)).toISOString(), "2027-01-13T08:00:00.000Z");
    // Samedi 18 h : lundi 9 h.
    assert.equal(avis.prochainEnvoi(new Date("2027-01-16T17:00:00Z")).toISOString(), "2027-01-18T08:00:00.000Z");
  });

  test("un client ne reçoit qu'un SMS, puis plus rien pendant trois mois", async () => {
    const { repo, fiche } = await avecFiche();
    const client = { numero: "+41791234567", nom: "Marie" };
    assert.equal((await avis.programmerApresService(repo, fiche, client, MARDI_10H)).ok, true);
    assert.equal((await avis.programmerApresService(repo, fiche, client, MARDI_10H)).raison, "deja-prevue");

    const { envois, sender } = boite();
    await avis.envoyerAvisDus(repo, { sender, maintenant: heures(MARDI_10H, 1) });
    assert.equal(envois.length, 0, "rien avant les deux heures");
    await avis.envoyerAvisDus(repo, { sender, maintenant: heures(MARDI_10H, 2) });
    await avis.envoyerAvisDus(repo, { sender, maintenant: heures(MARDI_10H, 3) });
    assert.equal(envois.length, 1);
    assert.match(envois[0].body, /ChIJtest/);
    assert.equal((await avis.programmerApresService(repo, fiche, client)).raison, "deja-sollicite");
  });

  test("un STOP reçu entre-temps est respecté", async () => {
    const { repo, fiche } = await avecFiche();
    await avis.programmerApresService(repo, fiche, { numero: "+41791234567", nom: null }, MARDI_10H);
    await repo.enregistrerDesabonnement("+41791234567", "stop");
    const { envois, sender } = boite();
    await avis.envoyerAvisDus(repo, { sender, maintenant: heures(MARDI_10H, 2) });
    assert.equal(envois.length, 0);
  });

  test("après une panne, ce qui était dû le jour ne part pas la nuit", async () => {
    const { repo, fiche } = await avecFiche();
    await avis.programmerApresService(repo, fiche, { numero: "+41791234567", nom: null }, MARDI_10H);
    const { envois, sender } = boite();
    await avis.envoyerAvisDus(repo, { sender, maintenant: heures(MARDI_10H, 16) });
    assert.equal(envois.length, 0);
    await avis.envoyerAvisDus(repo, { sender, maintenant: heures(MARDI_10H, 23) });
    assert.equal(envois.length, 1);
  });

  test("le message ne demande jamais si le client est content", async () => {
    // Règle de Google : tous les clients, sans tri selon la satisfaction.
    const { repo, fiche } = await avecFiche();
    await avis.programmerApresService(repo, fiche, { numero: "+41791234567", nom: null }, MARDI_10H);
    const { envois, sender } = boite();
    await avis.envoyerAvisDus(repo, { sender, maintenant: heures(MARDI_10H, 2) });
    assert.doesNotMatch(envois[0].body, /satisfait|content|heureux|si vous avez aim/i);
  });
});

describe("Rattacher une fiche par son nom", () => {
  test("la proposition d'un compte ne sert pas à un autre", async () => {
    const a = await compte("a@exemple.test");
    const b = await compte("b@exemple.test");
    const p = await ratt.proposerFiche(a.c, { nom: "Test", ville: "Sion" }, { resoudre });
    await assert.rejects(ratt.rattacherFiche(b.repo, b.c, p.jeton, ""), ratt.RattachementRefuse);
    await assert.rejects(ratt.rattacherFiche(a.repo, a.c, "faux", ""), ratt.RattachementRefuse);
  });

  test("une seule fiche par compte", async () => {
    const { repo, c } = await avecFiche();
    const p = await ratt.proposerFiche(c, { nom: "Autre", ville: "Sion" }, { resoudre });
    await assert.rejects(ratt.rattacherFiche(repo, c, p.jeton, ""), ratt.RattachementRefuse);
  });

  test("l'accord de Google reprendra la même fiche, sans la doubler", async () => {
    const { repo, u, c, fiche } = await avecFiche();
    const reprise = await repo.upsertGoogleProfile({
      companyId: c.id, googleLocationId: "locations/123", placeId: "ChIJtest", businessName: "Plomberie Test",
      address: null, city: "Sion", latitude: 46.23, longitude: 7.36, accessTokenEnc: null, refreshTokenEnc: null,
    });
    assert.equal(reprise.id, fiche.id);
    assert.equal((await repo.listProfilesForUser(u.id)).length, 1);
  });

  test("le tableau de bord ne montre plus l'exemple lyonnais", async () => {
    const { u } = await avecFiche();
    const d = await tdb.chargerTableauDeBord(u.id);
    assert.equal(d.sansFiche, false);
    assert.equal(d.suivi[0].motCle, "plombier sion");
    assert.equal(d.suivi[0].releve, null, "rien de mesuré : rien d'affiché");
  });

  test("le mot-clé proposé est celui qu'un client tape", () => {
    assert.equal(ratt.motCleSuggere("institut_beaute", "Sion"), "esthétique sion");
    assert.equal(ratt.motCleSuggere("autre", "Sion"), "");
  });
});

describe("Suivi de la position", () => {
  test("Basique voit deux relevés, Essentiel l'année", async () => {
    const jour = (n) => new Date(MARDI_10H.getTime() - n * 86400e3);
    const pts = (n) => Array.from({ length: 9 }, (_, i) => ({
      label: `A${i}`, area: `Z${i}`, lat: 1, lng: 1, position: i < n ? 2 : null, topCompetitorPlaceId: null,
    }));
    const faux = {
      listerMotsClesSuivis: async () => [{ motCle: "plombier sion", dernierReleve: null }],
      listerReleves: async (_, depuis) =>
        [[0, 5], [7, 4], [14, 2], [60, 1]]
          .map(([j, n]) => ({ motCle: "plombier sion", points: pts(n), le: jour(j) }))
          .filter((r) => r.le >= depuis),
    };
    const b = await suivi.suiviDesPositions(faux, "f", "basique", MARDI_10H);
    const e = await suivi.suiviDesPositions(faux, "f", "essentiel", MARDI_10H);
    assert.deepEqual(b[0].historique.map((h) => h.visibles), [5, 4]);
    assert.deepEqual(e[0].historique.map((h) => h.visibles), [5, 4, 2, 1]);
  });

  test("l'exemple de l'accueil ne montre que ce que le relevé sait mesurer", async () => {
    // Le relevé lit dix résultats : une « 22e place » serait une promesse fausse.
    const { geoGrid } = await import("../../data.ts");
    for (const p of geoGrid.points) assert.ok(p.position === null || p.position <= 10, p.area);
  });
});

describe("Publication de la semaine", () => {
  test("une seule, réservée à Professionnel, sans intervention inventée", async () => {
    const pro = await avecFiche("pro@exemple.test");
    const basique = await avecFiche("basique@exemple.test");
    // Le dépôt en mémoire contient aussi des comptes de démonstration.
    const fiches = (await pro.repo.listerFichesPourVideo()).filter((f) =>
      [pro.fiche.id, basique.fiche.id].includes(f.googleProfileId),
    );
    const repo = Object.assign(Object.create(pro.repo), {
      listerFichesPourVideo: async () =>
        fiches.map((f) => (f.googleProfileId === pro.fiche.id ? { ...f, planId: "professionnel" } : f)),
    });
    const mails = [];
    const sujets = [];
    const deps = {
      generateur: { async generate(x) { sujets.push(x.sujet); return "Un conseil."; } },
      sender: { async send(m) { mails.push(m); } },
    };
    // On balaie le lundi : la fenêtre exacte est testée avec le rapport SMS.
    const lundi = new Date();
    while (lundi.getUTCDay() !== 1) lundi.setUTCDate(lundi.getUTCDate() - 1);
    for (let h = 0; h < 24; h++) {
      lundi.setUTCHours(h, 5, 0, 0);
      await hebdo.preparerPublicationsHebdo(repo, { ...deps, maintenant: new Date(lundi) });
    }
    assert.deepEqual(mails.map((m) => m.to), ["pro@exemple.test"]);
    assert.ok(sujets.every((s) => ["conseil", "saison"].includes(s)));
  });
});

describe("L'IA parle-t-elle de vous ?", () => {
  const fauxRedis = () => {
    const m = new Map();
    return {
      async get(k) { return m.get(k) ?? null; },
      async set(k, v) { m.set(k, v); return "OK"; },
      async incr(k) { m.set(k, Number(m.get(k) ?? 0) + 1); return m.get(k); },
      async expire() { return 1; },
    };
  };
  const demande = { placeId: "p1", nom: "Dupont Sanitaire Sàrl", metier: "plombier", ville: "Sion" };

  test("reconnaît le nom malgré les accents, la casse et la forme juridique", () => {
    const f = ia.formesDuNom("Dupont Sanitaire Sàrl", "plombier", "Sion");
    assert.ok(ia.estCite("Je conseille **DUPONT sanitaire** à Sion.", f));
    assert.ok(!ia.estCite("Je conseille Martin Sanitaire à Sion.", f));
    assert.ok(ia.estCite("Essayez Val Transfer.", ia.formesDuNom("ValTransfer", "taxi", "Sion")));
  });

  test("un nom générique n'est pas mesuré : il apparaîtrait partout", async () => {
    const r = await ia.mesurerVisibiliteIa(
      { ...demande, nom: "Taxi Sion", metier: "taxi" },
      { redis: fauxRedis(), poser: async () => assert.fail("aucune question payée") },
    );
    assert.deepEqual(r, { mesure: false, raison: "nom-generique" });
  });

  test("compte les citations, et ne repaie pas la même demande du jour", async () => {
    const redis = fauxRedis();
    let n = 0;
    const poser = async () => (++n === 1 ? "Dupont Sanitaire" : "Personne en particulier");
    const a = await ia.mesurerVisibiliteIa(demande, { redis, poser });
    const b = await ia.mesurerVisibiliteIa(demande, { redis, poser });
    assert.equal(a.citations, 1);
    assert.deepEqual(a, b);
    assert.equal(n, 3);
  });

  test("le plafond du jour arrête la dépense", async () => {
    process.env.AUDIT_IA_PLAFOND_JOUR = "1";
    try {
      const redis = fauxRedis();
      let n = 0;
      const poser = async () => { n++; return "rien"; };
      await ia.mesurerVisibiliteIa(demande, { redis, poser });
      const r = await ia.mesurerVisibiliteIa({ ...demande, placeId: "p2" }, { redis, poser });
      assert.deepEqual(r, { mesure: false, raison: "plafond" });
      assert.equal(n, 3);
    } finally {
      delete process.env.AUDIT_IA_PLAFOND_JOUR;
    }
  });

  test("une réponse manquante ne passe pas pour « jamais cité »", async () => {
    const poser = async () => { throw new Error("panne"); };
    const r = await ia.mesurerVisibiliteIa(demande, { redis: fauxRedis(), poser });
    assert.deepEqual(r, { mesure: false, raison: "indisponible" });
  });
});

describe("Visibilité IA suivie chaque semaine", () => {
  const JOUR = 24;
  /** Un client Essentiel nommé « Plomberie Dubuis », à Sion. */
  async function client(planId = "essentiel", nom = "Plomberie Dubuis", tradeType = "plombier") {
    const repo = repoMod.getRepo();
    const u = await repo.createUser(`${nom}@exemple.test`, "mot-de-passe-long-12");
    await repo.createCompany({ userId: u.id, companyName: nom, tradeType, country: "CH" });
    const c = await repo.findCompanyForUser(u.id);
    const p = await ratt.proposerFiche(c, { nom, ville: "Sion" }, {
      resoudre: async () => ({ placeId: `ChIJ${nom}`, nom, adresse: "Rue 1", latitude: 46.2, longitude: 7.3 }),
    });
    const fiche = await ratt.rattacherFiche(repo, c, p.jeton, "");
    await repo.majAbonnement({ userId: u.id, planId, statut: "active" });
    return { repo, u, fiche, c: await repo.findCompanyForUser(u.id) };
  }
  /** Compte les questions par fiche : les comptes de démonstration en reçoivent aussi. */
  function robot(reponse) {
    const posees = [];
    return { posees, poser: async (question, ville) => { posees.push({ question, ville }); return reponse(posees.length); } };
  }
  /** Vide la file : deux fiches par passage, comme le planificateur. */
  async function passages(repo, deps) {
    for (let i = 0; i < 5; i++) await suiviIa.releverVisibiliteIa(repo, deps);
  }
  const aSion = (posees) => posees.filter((p) => p.ville === "Sion").length;

  test("trois questions par semaine, pas une de plus", async () => {
    const { repo } = await client();
    const r = robot(() => "Plomberie Dubuis");
    await passages(repo, { poser: r.poser, maintenant: MARDI_10H });
    await passages(repo, { poser: r.poser, maintenant: heures(MARDI_10H, 6 * JOUR) });
    assert.equal(aSion(r.posees), 3);
    await passages(repo, { poser: r.poser, maintenant: heures(MARDI_10H, 7 * JOUR) });
    assert.equal(aSion(r.posees), 6);
  });

  test("Basique et les comptes arrêtés ne déclenchent aucune question payée", async () => {
    const a = await client("basique", "Sanitaire Rey");
    const b = await client("essentiel", "Sanitaire Bonvin");
    await b.repo.majAbonnement({ userId: b.u.id, statut: "canceled" });
    const r = robot(() => "rien");
    await passages(a.repo, { poser: r.poser, maintenant: MARDI_10H });
    assert.equal(aSion(r.posees), 0);
    assert.equal(await suiviIa.etatVisibiliteIa(a.repo, a.fiche, a.c), null);
  });

  test("une panne n'enregistre rien et n'est pas repayée avant le lendemain", async () => {
    const { repo, fiche, c } = await client();
    const panne = robot(() => { throw new Error("panne"); });
    await passages(repo, { poser: panne.poser, maintenant: MARDI_10H });
    assert.equal(aSion(panne.posees), 3);
    assert.deepEqual((await suiviIa.etatVisibiliteIa(repo, fiche, c, MARDI_10H)).mois, []);
    const r = robot(() => "Plomberie Dubuis");
    await passages(repo, { poser: r.poser, maintenant: heures(MARDI_10H, JOUR) });
    assert.equal(aSion(r.posees), 3);
  });

  test("le client voit un total par mois, et le mois est celui de la Suisse", async () => {
    const { repo, fiche, c } = await client();
    // 31 janvier 23 h 30 à Londres : déjà le 1er février à Sion.
    for (const [quand, texte] of [
      ["2027-01-12T09:00:00Z", "Plomberie Dubuis"],
      ["2027-01-20T09:00:00Z", "Personne"],
      ["2027-01-31T23:30:00Z", "Personne"],
    ]) {
      await passages(repo, { poser: async () => texte, maintenant: new Date(quand) });
    }
    const e = await suiviIa.etatVisibiliteIa(repo, fiche, c, new Date("2027-02-02T09:00:00Z"));
    assert.deepEqual(e.mois, [
      { mois: "2027-02", citations: 0, total: 3 },
      { mois: "2027-01", citations: 3, total: 6 },
    ]);
    assert.equal(e.dernieres.length, 3);
    assert.ok(e.dernieres.every((d) => !d.citee));
  });

  test("un nom générique n'est pas mesuré, et l'écran dit pourquoi", async () => {
    const { repo, fiche, c } = await client("essentiel", "Plombier Sion");
    const r = robot(() => "Plombier Sion");
    await passages(repo, { poser: r.poser, maintenant: MARDI_10H });
    assert.equal(aSion(r.posees), 0);
    assert.equal((await suiviIa.etatVisibiliteIa(repo, fiche, c)).empechement, "nom");
  });

  test("le métier « Autre » vient du mot-clé, jamais du mot « Autre »", async () => {
    assert.equal(suiviIa.metierPourIa("autre", "tapissier Sion", "Sion"), "tapissier");
    assert.equal(suiviIa.metierPourIa("autre", null, "Sion"), "");
    const { repo, fiche, c } = await client("essentiel", "Maison Favre", "autre");
    assert.equal((await suiviIa.etatVisibiliteIa(repo, fiche, c)).empechement, "metier");
    await repo.creerMotCleSuivi(fiche.id, "tapissier sion");
    const r = robot(() => "rien");
    await passages(repo, { poser: r.poser, maintenant: MARDI_10H });
    assert.equal(aSion(r.posees), 3);
    for (const q of r.posees.filter((p) => p.ville === "Sion")) {
      assert.match(q.question, /tapissier/);
      assert.doesNotMatch(q.question, /autre|Favre/i, "ni « Autre », ni le nom du client");
    }
  });

  test("on promet de mesurer, jamais d'être cité, et pas « ChatGPT » dans le nom", async () => {
    const { PLANS } = await import("../../data.ts");
    const lignes = (id) => PLANS.find((p) => p.id === id).features.filter((f) => /Visibilité IA/.test(f));
    assert.equal(lignes("essentiel").length, 1);
    assert.equal(lignes("basique").length, 0);
    assert.doesNotMatch(lignes("essentiel")[0], /garanti|assur|ChatGPT|GPT/i);
  });
});

describe("Ce que les formules promettent", () => {
  test("ce qui n'est pas livré n'est jamais dans la liste cochée", async () => {
    const { PLANS, decouperFonctions } = await import("../../data.ts");
    for (const p of PLANS) {
      const { restantes, aVenir } = decouperFonctions(p.features);
      for (const f of restantes) assert.doesNotMatch(f, /bientôt|secrétaire|téléphone, note/i, f);
      for (const f of aVenir) assert.match(f, /^Bientôt : /);
    }
  });

  test("la fiche est faite une fois dans Basique, toute l'année dans Professionnel", async () => {
    const { PLANS } = await import("../../data.ts");
    const ligne = (id) => PLANS.find((p) => p.id === id).features.find((f) => /fiche Google/.test(f));
    assert.match(ligne("basique"), /^1 établissement : .*une fois au départ, dès le premier mois payé$/);
    assert.match(ligne("professionnel"), /toute l'année.*dès le premier mois payé$/);
  });

  test("l'e-mail de publication dit qu'elle n'est pas encore en ligne", async () => {
    const { composeEmailPublication } = await import("../publications/email.ts");
    const m = composeEmailPublication({ to: "a@exemple.test", businessName: "<b>X</b>", contenu: "Texte" });
    assert.match(m.text, /pas encore en ligne/);
    assert.match(m.text, /Répondez « oui »/);
    assert.doesNotMatch(m.html, /<b>X/);
  });
});

describe("Formule conseillée par l'audit", () => {
  test("jamais la plus chère sur une simple mauvaise position", () => {
    for (let v = 0; v <= 9; v++) assert.notEqual(conseil.conseillerFormule(v, 9).id, "professionnel");
    assert.equal(conseil.conseillerFormule(8, 9).id, "basique");
    assert.equal(conseil.conseillerFormule(2, 9).id, "essentiel");
  });

  test("la note va de 0 à 100", () => {
    assert.equal(conseil.noteVisibilite([1, 1]), 100);
    assert.equal(conseil.noteVisibilite([null, null]), 0);
    assert.equal(conseil.noteVisibilite([1, 3, 7, null]), 55);
  });
});
