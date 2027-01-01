import Link from "next/link";
import type { Metadata } from "next";
import PiedDePage from "@/components/PiedDePage";
import GeoPin from "@/components/GeoPin";
import { insecables, ordinalFr } from "@/lib/format";
import { ShimmerButton } from "@/components/ui/shimmer-button";
import { BlurFade } from "@/components/ui/blur-fade";
import { DotPattern } from "@/components/ui/dot-pattern";
import { Marquee } from "@/components/ui/marquee";
import Tarifs from "@/components/marketing/Tarifs";
import { PLANS, geoGrid, getGridStatus } from "@/lib/data";
import { THEMES } from "@/lib/diagnostic";
import { TRADE_LABELS } from "@/lib/trades";
import GainSimulator from "@/components/marketing/GainSimulator";
import Bandeau from "@/components/Bandeau";
import EntetePublic from "@/components/EntetePublic";
import { AgendaIcon, PhoneIcon, PinIcon, StarIcon } from "@/components/icons";
import { donneesAccueil } from "@/lib/donneesStructurees";

export const metadata: Metadata = {
  // Les mots que tape celui qui cherche ce service : ils n'étaient nulle part
  // sur la page (Déo, 31.12.2026).
  title: "Référencement local et SEO local sur Google Maps — MapArtisans",
  description:
    "Le SEO local pour les métiers qui dépendent de Google Maps : avis demandés automatiquement, position suivie quartier par quartier. Audit gratuit, sans compte.",
};


const PAINS = [
  {
    icone: <AgendaIcon />,
    t: "Pas le temps ?",
    d: "Vous êtes avec vos clients toute la journée. Demander un avis à chaque client passe après tout le reste — et souvent, ça ne passe jamais.",
  },
  {
    icone: <StarIcon />,
    t: "Trop peu d'avis ?",
    d: "Vos clients sont contents, mais n'y pensent pas une fois rentrés. Entre deux entreprises, on appelle celle dont les avis sont récents.",
  },
  {
    icone: <PinIcon />,
    t: "Introuvable à deux rues ?",
    d: "On peut être premier devant sa porte et absent dans la commune voisine. Sans le mesurer, personne ne le sait.",
  },
];

const FEATURES = [
  {
    t: "La demande d'avis automatique",
    d: "Vous notez les clients servis dans la journée. Deux heures plus tard, chacun reçoit un SMS avec le lien direct vers votre fiche Google. Tous le reçoivent, contents ou non : c'est la règle de Google, et elle protège votre fiche.",
  },
  {
    t: "Une réponse à chaque avis",
    d: "Un avis arrive, bon ou mauvais. Vous recevez la réponse par e-mail, écrite pour votre métier. Vous dites OK, nous la publions. Rien ne part sans vous.",
  },
  {
    t: "L'assistant virtuel",
    d: "Il répond à vos clients jour et nuit, sur votre site ou par un simple lien. Il retient ce que vous lui apprenez, note les demandes de rendez-vous et vous prévient par SMS.",
  },
  {
    t: "La Geo-Grid, sans jargon",
    d: "Votre visibilité quartier par quartier, relevée chaque semaine. Un point vert, ambre ou rouge par zone : vous voyez d'un coup d'œil où l'on ne vous trouve pas.",
  },
  {
    t: "Le rapport SMS hebdomadaire",
    d: "Pas de tableau de bord à consulter. Un SMS par semaine : votre position, et ce qui a changé depuis la semaine d'avant.",
  },
  {
    t: "Le QR code de collecte d'avis",
    d: "Au comptoir, sur vos factures, sur votre véhicule. Le client scanne, il arrive sur votre formulaire d'avis Google. Présenté à tout le monde, sans tri : c'est la seule méthode que Google autorise, et celle qui ne met jamais votre fiche en danger.",
  },
];

const FAQ = [
  {
    q: "Est-ce conforme aux règles de Google ?",
    a: "Oui. Nous n'utilisons que les services officiels de Google, et jamais votre mot de passe. La demande d'avis part à tous vos clients, sans tri selon leur satisfaction : c'est ce que Google exige.",
  },
  {
    q: "Faites-vous le SEO de mon site internet ?",
    a: "Nous faisons le SEO local, aussi appelé référencement local : votre fiche Google, vos avis et votre position sur Maps. Nous ne modifions pas votre site internet et nous n'écrivons pas d'articles.",
  },
  {
    q: "Puis-je annuler à tout moment ?",
    a: "Oui, en un clic depuis vos réglages. Sans frais de sortie. L'abonnement reste actif jusqu'à la fin du mois ou de l'année déjà payés.",
  },
  {
    q: "Combien de temps avant de voir un résultat ?",
    a: "Personne ne peut vous garantir une date : l'algorithme de Google n'appartient qu'à Google. Ce sur quoi nous nous engageons, c'est le travail fait : vos demandes d'avis envoyées, votre position mesurée chaque semaine.",
  },
  {
    q: "Je n'y connais rien en informatique.",
    a: "C'est prévu pour ça. Vous donnez le nom de votre entreprise et votre ville, et nous retrouvons votre fiche. Ensuite, un SMS par semaine vous dit où vous en êtes. Si vous voulez regarder de plus près, l'application tient sur votre téléphone et se lit en trente secondes.",
  },
  {
    q: "Et si j'arrête ?",
    a: "Votre fiche Google reste la vôtre, avec tous ses avis. Les demandes d'avis et les relevés s'arrêtent, rien n'est supprimé.",
  },
];

export default function LandingPage() {
  const visibles = geoGrid.points.filter((p) => {
    const s = getGridStatus(p.position);
    return s === "top1" || s === "top3";
  }).length;

  return (
    <div className="lp">
      {/* Le texte dit à un lecteur ce que fait MapArtisans ; ce balisage le dit
          à une machine. La page /questions en avait déjà un — c'est lui qui
          permet à un assistant de citer le produit avec ses sources. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(donneesAccueil()).replace(/</g, "\\u003c"),
        }}
      />
      {/* ---------------- 1. En-tête ---------------- */}
      <EntetePublic surAccueil />

      {/* ---------------- 2. Zone héros ---------------- */}
      <section className="lp-hero">
        <DotPattern
          className="lp-dots [mask-image:radial-gradient(400px_circle_at_center,white,transparent)]"
          width={22}
          height={22}
          cr={1}
        />
        <BlurFade delay={0.05} inView>
          <h1 className="lp-h1">
            Nous vous aidons à améliorer{" "}
            <span className="lp-accent">votre visibilité sur Google&nbsp;Maps</span>.
          </h1>
        </BlurFade>
        <BlurFade delay={0.12} inView>
          <p className="lp-sub">
            Le <strong>référencement local</strong>, ou <strong>SEO local</strong>, pour tous les
            métiers qui dépendent de leur place sur <strong>Google&nbsp;Maps</strong>. Récoltez vos
            avis et suivez votre position chaque semaine, pendant que vous travaillez.
          </p>
        </BlurFade>
        <BlurFade delay={0.2} inView>
          {/* Le bandeau répète les mots pour tourner sans fin : un lecteur d'écran
              lit la liste, une seule fois. */}
          <ul className="sr-only">
            {THEMES.map((mot) => (
              <li key={mot}>{mot}</li>
            ))}
          </ul>
          <Marquee aria-hidden pauseOnHover className="lp-mots [--duration:18s] [--gap:0.6rem]">
            {THEMES.map((mot) => (
              <span key={mot} className="lp-label">
                {mot}
              </span>
            ))}
          </Marquee>
        </BlurFade>
        <BlurFade delay={0.28} inView>
          <div className="lp-cta-row">
            <Link href="/onboarding">
              <ShimmerButton
                className="lp-shimmer"
                /* `--bouton` et non `--accent` : le bouton porte du BLANC, et
                   en theme sombre `--accent` devient un violet clair sur
                   lequel le blanc tombe a 2,7 de contraste. `--bouton` est la
                   seule teinte tenue dans les deux themes (5,70). */
                background="var(--bouton)"
                shimmerColor="#ffffff"
                borderRadius="999px"
              >
                Activer mon essai gratuit de 14 jours
              </ShimmerButton>
            </Link>
            <Link href="#tarifs" className="lp-btn-ghost">
              Voir les tarifs
            </Link>
          </div>
          {/* Deux clauses insécables, séparées par l'espacement et non par un
              caractère. « clic » se retrouvait seul sur une deuxième ligne ;
              un point médian aurait alors ouvert cette ligne, ou pendu au bout
              de la précédente. L'écart fait le même travail sans jamais se
              retrouver au mauvais endroit. */}
          <p className="lp-reassure">
            <span>Formule Basique, sans carte bancaire</span>
            <span>Résiliable en un clic</span>
          </p>
        </BlurFade>
      </section>

      {/* ---------------- 3. Le problème ---------------- */}
      <section className="lp-section lp-proof">
        <BlurFade delay={0.05} inView>
          {/* Bloc d'introduction centré, à la différence des trois cartes qui
              suivent : c'est une affirmation adressée au lecteur, pas une liste
              à parcourir. Centrée, elle se lit d'un bloc ; alignée à gauche au
              milieu d'une page large, elle se perdait sur le côté. */}
          <div className="lp-intro">
            <p className="lp-label">Le problème</p>
            <h2 className="lp-h2">
              Vous êtes le meilleur sur le terrain.
              <br />
              Encore faut-il qu&apos;on vous trouve.
            </h2>
            <p className="lp-lede">
              Sortez votre téléphone, cherchez votre métier dans votre ville. Comptez combien
              d&apos;entreprises apparaissent avant de devoir appuyer sur « Plus de résultats ».
              Google n&apos;en montre que trois.
            </p>
          </div>
        </BlurFade>

        <div className="lp-pains">
          {PAINS.map((p, i) => (
            <BlurFade key={p.t} delay={0.12 + i * 0.07} inView>
              <div className="lp-pain">
                <span className="pb-pastille" aria-hidden="true">
                  {p.icone}
                </span>
                <h3 className="lp-pain-t">{insecables(p.t)}</h3>
                <p className="lp-pain-d">{p.d}</p>
              </div>
            </BlurFade>
          ))}
        </div>

        <BlurFade delay={0.15} inView>
          <div className="lp-grid-demo">
            <p className="dg-mot">Exemple</p>
            <h3 className="lp-grid-kw">«&nbsp;{geoGrid.keyword}&nbsp;»</h3>
            <div className="lp-grid">
              {geoGrid.points.map((p) => (
                // Le quartier est SOUS le repère, pas dedans : la tête du
                // repère n'a la place que d'un chiffre, et c'est ce chiffre
                // qu'on vient lire. Le nom du lieu situe, il ne se déchiffre
                // pas dans l'urgence.
                <div key={p.label} className="lp-dot">
                  <GeoPin position={p.position} status={getGridStatus(p.position)} />
                  <span className="lp-dot-area">{p.area}</span>
                  <span className={`lp-dot-rank ${getGridStatus(p.position)}`}>
                    {ordinalFr(p.position)}
                  </span>
                </div>
              ))}
            </div>
            <div className="lp-grid-legend">
              <span><i style={{ background: "var(--rank-top1)" }} />Top 3 : on vous appelle</span>
              <span><i style={{ background: "var(--status-warn)" }} />4 à 10 : on ne vous voit pas</span>
              <span><i style={{ background: "var(--status-bad)" }} />Au-delà : vous n&apos;existez pas</span>
            </div>
            <p className="lp-grid-note">
              {visibles} points sur {geoGrid.points.length} dans le top 3. Les autres sont autant
              d&apos;appels qui partent chez un concurrent.
            </p>
          </div>
        </BlurFade>

        <BlurFade delay={0.25} inView>
          <div className="lp-inline-cta">
            <div>
              <h3 className="lp-inline-t">Vous voulez voir votre propre carte&nbsp;?</h3>
              <div className="lp-inline-d">
                Audit gratuit, sans compte : votre position sur Google, et ce que l&apos;IA dit de
                vous.
              </div>
            </div>
            <Link href="/audit" className="lp-btn btn-blanc">
              Faire mon audit
            </Link>
          </div>
        </BlurFade>
      </section>

      {/* ---------------- Métiers ---------------- */}
      <section className="lp-marquee-wrap">
        <Marquee pauseOnHover className="[--duration:32s]">
          {TRADE_LABELS.map((t) => (
            <span key={t} className="lp-trade">
              {t}
            </span>
          ))}
        </Marquee>
        <p className="lp-marquee-note">
          Pensé pour tous les métiers qu&apos;on cherche près de chez soi, depuis un téléphone.
        </p>
      </section>

      {/* ---------------- 4. Fonctionnalités ---------------- */}
      <section className="lp-section" id="fonctionnalites">
        <BlurFade delay={0.05} inView>
          <p className="lp-label">Ce que fait MapArtisans</p>
          <h2 className="lp-h2">SEO local et Google&nbsp;Maps : ce que nous faisons pour vous.</h2>
        </BlurFade>
        <div className="lp-features">
          {FEATURES.map((f, i) => (
            <BlurFade key={f.t} delay={0.1 + i * 0.07} inView>
              <div className="lp-feature">
                <span className="pg-numero" aria-hidden="true">
                  {i + 1}
                </span>
                <div>
                  <h3 className="lp-feature-t">{f.t}</h3>
                  <p className="lp-feature-d">{insecables(f.d)}</p>
                </div>
              </div>
            </BlurFade>
          ))}
        </div>
        {/* À part des fonctions numérotées, et sans bouton : il n'est pas encore livré. */}
        <BlurFade delay={0.15} inView>
          <Bandeau
            icone={<PhoneIcon />}
            etiquette="Bientôt"
            titre="Un assistant répond à votre téléphone"
            texte={
              <>
                Vous êtes en plein travail&nbsp;? Il répond, note le rendez-vous et vous alerte par
                SMS. Prévu dans la formule Professionnel.
              </>
            }
          />
        </BlurFade>
      </section>

      {/* ---------------- Simulateur ---------------- */}
      <section className="lp-section">
        <BlurFade delay={0.05} inView>
          <p className="lp-label">Est-ce rentable pour vous&nbsp;?</p>
          <h2 className="lp-h2">Faites le calcul avec vos propres chiffres.</h2>
          <p className="lp-lede">
            Pas de moyenne inventée : indiquez ce que vous facturez réellement, on vous dit à
            partir de quand l&apos;abonnement est remboursé.
          </p>
        </BlurFade>
        <BlurFade delay={0.15} inView>
          <GainSimulator planAmount={PLANS[0].amount} />
        </BlurFade>
        <BlurFade delay={0.15} inView>
          <div className="lp-inline-cta">
            <div>
              <h3 className="lp-inline-t">Deux minutes suffisent pour commencer</h3>
              <div className="lp-inline-d">Quatorze jours d&apos;essai avec Basique, sans carte bancaire.</div>
            </div>
            <Link href="/onboarding" className="lp-btn btn-blanc">
              Essayer
            </Link>
          </div>
        </BlurFade>
      </section>

      {/* ---------------- 6. Tarifs ---------------- */}
      <section className="lp-section" id="tarifs">
        <BlurFade delay={0.05} inView>
          <p className="lp-label">Tarifs</p>
          <h2 className="lp-h2">Au mois ou à l&apos;année. Résiliable en un clic.</h2>
          <p className="lp-lede">
            Nous faisons ce que Google recommande pour faire monter votre fiche Google vers les
            premiers résultats, et vous voyez votre position chaque semaine.
          </p>
          <p className="lp-lede">
            Quatorze jours d&apos;essai gratuit avec Basique, sans carte bancaire. Payer
            l&apos;année d&apos;avance coûte 10 % de moins. Tarifs en francs suisses.
          </p>
        </BlurFade>

        <Tarifs />
      </section>

      {/* ---------------- 7. FAQ ---------------- */}
      <section className="lp-section">
        <BlurFade delay={0.05} inView>
          <p className="lp-label">Vous vous demandez</p>
          <h2 className="lp-h2">Les questions qu&apos;on nous pose</h2>
        </BlurFade>
        <div className="lp-faq">
          {FAQ.map((f, i) => (
            <BlurFade key={f.q} delay={0.1 + i * 0.05} inView>
              <div className="lp-faq-item">
                <h3 className="lp-faq-q">{insecables(f.q)}</h3>
                <p className="lp-faq-a">{insecables(f.a)}</p>
              </div>
            </BlurFade>
          ))}
        </div>
      </section>

      {/* ---------------- CTA final ---------------- */}
      <section className="lp-final">
        <BlurFade delay={0.05} inView>
          <h2 className="lp-final-h">
            Pendant que vous lisez ceci,
            <br />
            quelqu&apos;un cherche votre métier près de chez vous.
          </h2>
          <p className="lp-final-p">
            La seule question, c&apos;est de savoir s&apos;il vous trouve.
          </p>
          <Link href="/onboarding" className="lp-btn btn-blanc">
            Activer mon essai gratuit de 14 jours
          </Link>
          <p className="lp-reassure">Formule Basique, sans carte bancaire</p>
        </BlurFade>
      </section>

      <PiedDePage />
    </div>
  );
}
