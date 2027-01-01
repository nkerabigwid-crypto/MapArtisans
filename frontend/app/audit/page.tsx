import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import Logo from "@/components/Logo";
import { PLANS, getGridStatus, type PlanId } from "@/lib/data";
import { insecables } from "@/lib/format";
import { conseillerFormule, noteVisibilite } from "@/lib/conseilFormule";
import { auditPublic, QuotaAuditDepasse } from "@/lib/server/tracking/audit";
import { EtablissementIntrouvable } from "@/lib/server/tracking/resoudre";
import { mesurerVisibiliteIa, nettoyerSaisie } from "@/lib/server/tracking/visibiliteIa";
import Bandeau from "@/components/Bandeau";
import EntetePublic from "@/components/EntetePublic";
import FormulaireAudit from "@/components/FormulaireAudit";
import PiedDePage from "@/components/PiedDePage";
import { PinIcon } from "@/components/icons";
import { metadonneesAudit } from "@/lib/metadonneesAudit";

/** node:crypto et Redis : cette page fait un vrai relevé côté serveur. */
export const runtime = "nodejs";
/** Jamais mise en cache par Next : le cache utile est celui de Redis, qui
 *  porte aussi le quota. Un cache de page court-circuiterait le compteur. */
export const dynamic = "force-dynamic";

type Parametres = Promise<Record<string, string | string[] | undefined>>;

function lireParametre(params: Awaited<Parametres>, cle: string): string {
  const v = params[cle];
  return (Array.isArray(v) ? v[0] : v)?.trim() || "";
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Parametres;
}): Promise<Metadata> {
  const params = await searchParams;
  return metadonneesAudit(lireParametre(params, "nom"), lireParametre(params, "ville"));
}

/**
 * Audit de visibilité, imprimable en PDF.
 *
 * C'est la reprise du point fort de BrightLocal (rapports en marque blanche),
 * qui est ce qui justifie le plan Agence : un commercial arrive chez un
 * prospect avec sa carte de visibilité déjà imprimée.
 *
 * Choix technique : une page HTML avec une feuille de style `@media print`,
 * pas une génération PDF côté serveur. Deux raisons concrètes :
 *
 * · Aucune dépendance lourde (Puppeteer et consorts embarquent un Chromium
 *   entier — ~300 Mo, un cauchemar à déployer en serverless).
 * · Le commercial peut relire et ajuster à l'écran avant d'imprimer, ce qu'un
 *   PDF généré en aveugle ne permet pas.
 *
 * L'export se fait par Ctrl+P → « Enregistrer au format PDF », natif sur tous
 * les navigateurs et systèmes.
 */

const STATUS_TEXT: Record<string, string> = {
  top1: "1re position",
  top3: "Visible dans le top 3",
  warn: "Première page, mais hors du pack",
  bad: "Hors radar",
};

/** Ce que chaque formule change, en une phrase lisible à l'impression. */
const POUR_QUI: Record<PlanId, string> = {
  basique:
    "Votre fiche Google créée ou mise à jour au départ. Vos clients servis reçoivent la demande d'avis tout seuls, et chaque avis reçoit sa réponse après votre OK. Une recherche suivie, un SMS chaque semaine.",
  essentiel:
    "Tout Basique, plus un assistant virtuel qui répond à vos clients, cinq recherches suivies, un an d'historique, le QR code, et l'IA interrogée chaque semaine pour voir si elle vous cite.",
  professionnel:
    "Tout Essentiel, plus votre fiche Google et vos réseaux sociaux gérés par nous toute l'année, et l'agenda en ligne.",
};

/**
 * Réponse de l'IA, chargée APRÈS le reste.
 *
 * Trois recherches prennent une demi-minute. Suspense laisse lire la position
 * tout de suite au lieu de faire attendre devant une page blanche.
 */
async function SectionIa(demande: {
  placeId: string;
  nom: string;
  metier: string;
  ville: string;
}) {
  const r = await mesurerVisibiliteIa(demande);
  if (!r.mesure) {
    return (
      <p className="audit-lede">
        {r.raison === "nom-generique"
          ? "Non mesuré\u00a0: le nom de votre entreprise ne contient que votre métier et votre ville. Impossible de savoir si l'IA parle de vous ou du métier en général."
          : "Non mesuré aujourd'hui. Relancez l'audit demain\u00a0: le reste de cette page est à jour."}
      </p>
    );
  }
  return (
    <>
      <p className="audit-lede">
        Citée <b>{r.citations} fois sur {r.reponses.length}</b>. Nous avons posé ces questions à
        l&apos;IA d&apos;OpenAI, l&apos;éditeur de ChatGPT, comme le ferait un client.
      </p>
      <table className="audit-table">
        <thead>
          <tr>
            <th>Question posée</th>
            <th>Êtes-vous cité&nbsp;?</th>
          </tr>
        </thead>
        <tbody>
          {r.reponses.map((x) => (
            <tr key={x.question}>
              <td>{insecables(x.question)}</td>
              <td className={`audit-pos ${x.cite ? "top3" : "bad"}`}>{x.cite ? "oui" : "non"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="audit-legal">
        L&apos;IA ne répond pas deux fois la même chose&nbsp;: ce test donne une tendance, pas un
        classement. Avec la formule Essentiel, nous reposons ces questions chaque semaine et vous
        voyez le total du mois.
      </p>
    </>
  );
}

/**
 * Deux usages, une seule page.
 *
 * Sans paramètres, elle présente un formulaire : l'artisan tape son nom et
 * voit sa position. Avec paramètres, elle affiche le relevé — c'est cette
 * forme que le commercial imprime, l'URL déjà remplie.
 *
 * Le repli sur les données de démonstration n'est PAS un décor : il permet de
 * montrer à quoi ressemble un audit sans consommer d'appel facturé, et sert de
 * gabarit d'impression.
 */
export default async function AuditPage({
  searchParams,
}: {
  searchParams: Parametres;
}) {
  const params = await searchParams;
  const lire = (c: string) => lireParametre(params, c);
  const nom = lire("nom");
  const ville = lire("ville");
  const metier = nettoyerSaisie(lire("metier"));

  if (!nom || !ville) return <FormulaireAudit />;

  // L'adresse du visiteur porte le quota. Derrière Caddy, c'est
  // `x-forwarded-for` qui la donne ; en son absence on retombe sur une valeur
  // commune, ce qui rend le quota global — plus strict, jamais plus laxiste.
  const entetes = await headers();
  const empreinte = entetes.get("x-forwarded-for")?.split(",")[0].trim() || "inconnu";

  let releve;
  try {
    releve = await auditPublic(
      {
        nom,
        ville,
        metier: metier || undefined,
        motCle: lire("motcle") || undefined,
        pays: lire("pays") || undefined,
      },
      empreinte,
    );
  } catch (erreur) {
    const attendue =
      erreur instanceof EtablissementIntrouvable || erreur instanceof QuotaAuditDepasse;
    // Une erreur attendue s'explique à l'artisan ; le reste part au journal et
    // ne s'affiche pas — un message brut de Google n'aiderait personne.
    if (!attendue) console.error("[audit] relevé en échec :", erreur);
    return (
      <FormulaireAudit
        nom={nom}
        ville={ville}
        metier={metier}
        erreur={
          attendue
            ? (erreur as Error).message
            : "Le relevé n'a pas abouti. Réessayez dans un moment."
        }
      />
    );
  }

  const points = releve.points.map((p) => ({
    label: p.label,
    area: p.area,
    position: p.position,
    status: getGridStatus(p.position),
    // Le nom du concurrent n'est PAS résolu ici. La conformité l'interdit hors
    // du produit — voir §Conformité dans geoGrid.ts.
  }));

  const visibles = points.filter((p) => p.status === "top1" || p.status === "top3").length;
  const masques = points.filter((p) => p.status === "warn").length;
  const absents = points.filter((p) => p.status === "bad").length;
  const trouves = points.filter((p) => p.position !== null);
  const meilleure = trouves.length ? Math.min(...trouves.map((p) => p.position as number)) : null;

  const note = noteVisibilite(points.map((p) => p.position));
  const conseil = conseillerFormule(visibles, points.length);

  const aujourdhui = new Date().toLocaleDateString("fr-CH", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div className="lp">
    <EntetePublic />
    <main className="audit">
      <div className="audit-marque">
        <Logo taille={1.1} />
      </div>
      <Bandeau
        page
        icone={<PinIcon />}
        etiquette="Audit de visibilité Google Maps"
        titre={releve.etablissement.nom}
        texte={
          <>
            <span className="audit-trade">{releve.motCle}</span>, {ville}. Relevé du {aujourdhui}.
          </>
        }
      >
        <p className="dg-score">
          <b>{note}</b> sur 100
        </p>
        <span className="dg-jauge" aria-hidden="true">
          <i style={{ width: `${note}%` }} />
        </span>
        <p className="pb-texte">
          Votre note de visibilité&nbsp;: {visibles} secteurs sur {points.length} dans le top 3.
        </p>
      </Bandeau>

      <section className="card">
        <p className="audit-note">
          Google n&apos;affiche que trois fiches avant qu&apos;un utilisateur doive appuyer sur
          «&nbsp;Plus de résultats&nbsp;». Sur les {points.length} points relevés autour de votre
          adresse, vous y êtes {visibles} fois.
        </p>
        <p className="audit-legal">
          Calcul de la note&nbsp;: 100 points par secteur où vous êtes 1er, 80 si vous êtes 2e ou
          3e, 40 de la 4e à la 10e place, 0 au-delà. La note est la moyenne.
        </p>
      </section>

      <section className="card audit-block">
        <h2 className="audit-h2">Relevé point par point</h2>
        <p className="audit-lede">
          Mot-clé analysé&nbsp;: «&nbsp;{releve.motCle}&nbsp;». Chaque ligne correspond à une recherche
          effectuée depuis un endroit précis de votre zone d&apos;intervention.
        </p>
        <table className="audit-table">
          <thead>
            <tr>
              <th>Secteur</th>
              <th>Position</th>
              <th>Situation</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.label}>
                <td>
                  <b>{p.area}</b>
                  <span className="audit-ref"> ({p.label})</span>
                </td>
                <td className={`audit-pos ${p.status}`}>
                  {/* « 1re », pas « 1e » : en français seul le premier rang prend
                      cette forme, les suivants restent en « e ». */}
                  {p.position === null
                    ? "introuvable"
                    : `${p.position}${p.position === 1 ? "re" : "e"}`}
                </td>
                <td>{STATUS_TEXT[p.status]}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="audit-attrib">Données Google Maps</p>
      </section>

      <section className="card audit-block">
        <h2 className="audit-h2">Ce que cela signifie</h2>
        <div className="audit-cards">
          <div className="audit-card good">
            <div className="audit-card-n">{visibles}</div>
            <div className="audit-card-t">secteurs où l&apos;on vous trouve</div>
            <p>Vous êtes dans le pack affiché par défaut. C&apos;est là que naissent les appels.</p>
          </div>
          <div className="audit-card warn">
            <div className="audit-card-n">{masques}</div>
            <div className="audit-card-t">secteurs où vous êtes 4e à 10e</div>
            <p>
              Vous existez, mais hors du pack. C&apos;est la zone où un gain de quelques places
              change tout. Le travail y est le plus rentable.
            </p>
          </div>
          <div className="audit-card bad">
            <div className="audit-card-n">{absents}</div>
            <div className="audit-card-t">secteurs où vous êtes absent</div>
            <p>
              Au-delà de la 10e position, personne ne descend. Ces recherches sont perdues
              aujourd&apos;hui.
            </p>
          </div>
        </div>
        {meilleure !== null && (
          <p className="audit-note">
            Votre meilleure position relevée est la{" "}
            <b>
              {meilleure}
              {meilleure === 1 ? "re" : "e"}
            </b>
            . C&apos;est la preuve que
            votre fiche est capable de ressortir. Le travail consiste à obtenir la même place dans
            les autres secteurs.
          </p>
        )}
      </section>

      <section className="card audit-block">
        <h2 className="audit-h2">Et l&apos;IA, parle-t-elle de vous&nbsp;?</h2>
        <Suspense
          fallback={
            <p className="audit-lede" role="status">
              Nous posons trois questions à l&apos;IA. Réponse dans une trentaine de secondes…
            </p>
          }
        >
          <SectionIa
            placeId={releve.etablissement.placeId}
            nom={releve.etablissement.nom}
            metier={metier || releve.motCle}
            ville={ville}
          />
        </Suspense>
      </section>

      <section className="card audit-block">
        <h2 className="audit-h2">La formule que nous vous conseillons</h2>
        <p className="audit-lede">{conseil.pourquoi}</p>
        <div className="audit-cards">
          {PLANS.map((p) => (
            <div
              key={p.id}
              className={`audit-card${p.id === conseil.id ? " audit-card--conseil" : ""}`}
            >
              <div className="audit-card-t">
                {p.name}
                {p.id === conseil.id && " · conseillée pour vous"}
              </div>
              <div className="audit-card-n audit-card-prix">{p.amount} CHF / mois</div>
              <p>{POUR_QUI[p.id]}</p>
            </div>
          ))}
        </div>
        <p className="audit-legal">
          Seul Google décide du classement&nbsp;: aucune formule ne garantit une place. Nous agissons
          sur ce qui dépend de vous, les avis et une fiche vivante, et nous mesurons le résultat
          chaque semaine.
        </p>
      </section>

      <section className="audit-cta">
        <h2 className="audit-h2">Essayez Basique pendant 14 jours</h2>
        <p>
          Le compte se crée en deux minutes, sans carte bancaire. Votre fiche se retrouve par son
          nom et sa ville.
        </p>
        <Link
          href={`/onboarding?entreprise=${encodeURIComponent(releve.etablissement.nom)}`}
          className="lp-btn btn-blanc no-print"
        >
          Créer mon compte MapArtisans
        </Link>
        <p className="audit-cta-print">
          Pour démarrer&nbsp;: mapartisans.com/onboarding
        </p>
      </section>

      <p className="audit-legal no-print">
        Pour garder cet audit en PDF&nbsp;: imprimez la page, puis choisissez «&nbsp;Enregistrer au
        format PDF&nbsp;».
      </p>

      <footer className="audit-foot">
        {/* « Édité en Suisse » : la mention précédente accolait le nom de la marque
            au pays, ce qui se lisait comme une limite de marché. C'est le pays de
            l'éditeur, pas celui des clients — six pays francophones sont servis,
            et un artisan belge ou québécois qui croit le service réservé à la
            Suisse referme la page. */}
        <span>MapArtisans · Édité en Suisse</span>
        <span>Audit généré le {aujourdhui}</span>
      </footer>
    </main>
    <PiedDePage />
    </div>
  );
}
