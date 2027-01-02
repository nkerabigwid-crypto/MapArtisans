import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import Logo from "@/components/Logo";
import { PLANS, getGridStatus } from "@/lib/data";
import { insecables, ordinal } from "@/lib/format";
import type { Langue } from "@/lib/langue";
import { AUDIT } from "@/lib/textes/audit";
import { texteFormule } from "@/lib/textes/formules";
import { conseillerFormule, noteVisibilite } from "@/lib/conseilFormule";
import { auditPublic, QuotaAuditDepasse } from "@/lib/server/tracking/audit";
import { EtablissementIntrouvable } from "@/lib/server/tracking/resoudre";
import { mesurerVisibiliteIa, nettoyerSaisie } from "@/lib/server/tracking/visibiliteIa";
import Bandeau from "@/components/Bandeau";
import EntetePublic from "@/components/EntetePublic";
import FormulaireAudit from "@/components/marketing/FormulaireAudit";
import PiedDePage from "@/components/PiedDePage";
import { PinIcon } from "@/components/icons";

/**
 * Audit de visibilité, imprimable en PDF, en français et en anglais.
 * Les mots sont dans lib/textes/audit.tsx.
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

export type ParametresAudit = Promise<Record<string, string | string[] | undefined>>;

export function lireParametre(params: Awaited<ParametresAudit>, cle: string): string {
  const v = params[cle];
  return (Array.isArray(v) ? v[0] : v)?.trim() || "";
}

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
  adresse: string | null;
  langue: Langue;
}) {
  const t = AUDIT[demande.langue].ia;
  const r = await mesurerVisibiliteIa(demande);
  if (!r.mesure) {
    return (
      <p className="audit-lede">
        {insecables(r.raison === "nom-generique" ? t.nomGenerique : t.nonMesure)}
      </p>
    );
  }
  return (
    <>
      <p className="audit-lede">{t.resultat(r.citations, r.reponses.length)}</p>
      <table className="audit-table">
        <thead>
          <tr>
            <th>{t.colonnes[0]}</th>
            <th>{insecables(t.colonnes[1])}</th>
          </tr>
        </thead>
        <tbody>
          {r.reponses.map((x) => (
            <tr key={x.question}>
              <td>{insecables(x.question)}</td>
              <td className={`audit-pos ${x.cite ? "top3" : "bad"}`}>{x.cite ? t.oui : t.non}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="audit-legal">{insecables(t.mention)}</p>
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
export default async function Audit({
  searchParams,
  langue,
}: {
  searchParams: ParametresAudit;
  langue: Langue;
}) {
  const t = AUDIT[langue];
  const params = await searchParams;
  const lire = (c: string) => lireParametre(params, c);
  const nom = lire("nom");
  const ville = lire("ville");
  const metier = nettoyerSaisie(lire("metier"));

  if (!nom || !ville) return <FormulaireAudit langue={langue} />;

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
    const message =
      erreur instanceof EtablissementIntrouvable
        ? t.erreurs.introuvable(erreur.requete)
        : erreur instanceof QuotaAuditDepasse
          ? t.erreurs.quota
          : t.erreurs.panne;
    // Une erreur attendue s'explique à l'artisan ; le reste part au journal et
    // ne s'affiche pas — un message brut de Google n'aiderait personne.
    if (message === t.erreurs.panne) console.error("[audit] relevé en échec :", erreur);
    return (
      <FormulaireAudit
        nom={nom}
        ville={ville}
        metier={metier}
        erreur={message}
        langue={langue}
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
  const conseil = conseillerFormule(visibles, points.length, langue);

  const aujourdhui = new Date().toLocaleDateString(t.dateDe, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div className="lp">
    <EntetePublic page="/audit" langue={langue} />
    <main className="audit">
      <div className="audit-marque">
        <Logo taille={1.1} />
      </div>
      <Bandeau
        page
        icone={<PinIcon />}
        etiquette={t.etiquette}
        titre={releve.etablissement.nom}
        texte={
          <>
            <span className="audit-trade">{releve.motCle}</span>, {ville}. {t.releveDu(aujourdhui)}
          </>
        }
      >
        <p className="dg-score">
          <b>{note}</b> {t.sur100}
        </p>
        <span className="dg-jauge" aria-hidden="true">
          <i style={{ width: `${note}%` }} />
        </span>
        <p className="pb-texte">{insecables(t.note(visibles, points.length))}</p>
      </Bandeau>

      <section className="card">
        <p className="audit-note">{insecables(t.troisFiches(visibles, points.length))}</p>
        <p className="audit-legal">{insecables(t.calcul)}</p>
      </section>

      <section className="card audit-block">
        <h2 className="audit-h2">{t.detail.titre}</h2>
        <p className="audit-lede">{insecables(t.detail.texte(releve.motCle))}</p>
        <table className="audit-table">
          <thead>
            <tr>
              {t.detail.colonnes.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.label}>
                <td>
                  <b>{t.detail.zone(p.area)}</b>
                  <span className="audit-ref"> ({p.label})</span>
                </td>
                <td className={`audit-pos ${p.status}`}>
                  {p.position === null ? t.detail.introuvable : ordinal(p.position, langue)}
                </td>
                <td>{t.detail.statuts[p.status]}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="audit-attrib">{t.detail.source}</p>
      </section>

      <section className="card audit-block">
        <h2 className="audit-h2">{t.sens.titre}</h2>
        <div className="audit-cards">
          <div className="audit-card good">
            <div className="audit-card-n">{visibles}</div>
            <div className="audit-card-t">{t.sens.visibles[0](visibles)}</div>
            <p>{t.sens.visibles[1]}</p>
          </div>
          <div className="audit-card warn">
            <div className="audit-card-n">{masques}</div>
            <div className="audit-card-t">{t.sens.masques[0](masques)}</div>
            <p>{t.sens.masques[1]}</p>
          </div>
          <div className="audit-card bad">
            <div className="audit-card-n">{absents}</div>
            <div className="audit-card-t">{t.sens.absents[0](absents)}</div>
            <p>{t.sens.absents[1]}</p>
          </div>
        </div>
        {meilleure !== null && (
          <p className="audit-note">{t.sens.meilleure(ordinal(meilleure, langue))}</p>
        )}
      </section>

      <section className="card audit-block">
        <h2 className="audit-h2">{insecables(t.ia.titre)}</h2>
        <Suspense
          fallback={
            <p className="audit-lede" role="status">
              {t.ia.attente}
            </p>
          }
        >
          <SectionIa
            placeId={releve.etablissement.placeId}
            nom={releve.etablissement.nom}
            metier={metier || releve.motCle}
            ville={ville}
            adresse={releve.etablissement.adresse}
            langue={langue}
          />
        </Suspense>
      </section>

      <section className="card audit-block">
        <h2 className="audit-h2">{t.formule.titre}</h2>
        <p className="audit-lede">{conseil.pourquoi}</p>
        <div className="audit-cards">
          {PLANS.map((p) => (
            <div
              key={p.id}
              className={`audit-card${p.id === conseil.id ? " audit-card--conseil" : ""}`}
            >
              <div className="audit-card-t">
                {texteFormule(p.id, langue).name}
                {p.id === conseil.id && ` · ${t.formule.conseillee}`}
              </div>
              <div className="audit-card-n audit-card-prix">
                {p.amount} {t.formule.parMois}
              </div>
              <p>{t.formule.pourQui[p.id]}</p>
            </div>
          ))}
        </div>
        <p className="audit-legal">{insecables(t.formule.mention)}</p>
      </section>

      <section className="audit-cta">
        <h2 className="audit-h2">{t.essai.titre}</h2>
        <p>{t.essai.texte}</p>
        <Link
          href={`/onboarding?entreprise=${encodeURIComponent(releve.etablissement.nom)}`}
          className="lp-btn btn-blanc no-print"
        >
          {t.essai.bouton}
        </Link>
        <p className="audit-cta-print">{insecables(t.essai.imprime)}</p>
      </section>

      <p className="audit-legal no-print">{insecables(t.pdf)}</p>

      <footer className="audit-foot">
        {/* « Édité en Suisse » : la mention précédente accolait le nom de la marque
            au pays, ce qui se lisait comme une limite de marché. C'est le pays de
            l'éditeur, pas celui des clients — six pays francophones sont servis,
            et un artisan belge ou québécois qui croit le service réservé à la
            Suisse referme la page. */}
        <span>MapArtisans · {t.edite}</span>
        <span>{t.genereLe(aujourdhui)}</span>
      </footer>
    </main>
    <PiedDePage langue={langue} />
    </div>
  );
}
