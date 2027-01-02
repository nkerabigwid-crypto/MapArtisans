import Link from "next/link";
import PiedDePage from "@/components/PiedDePage";
import GeoPin from "@/components/GeoPin";
import { insecables, ordinal } from "@/lib/format";
import { ShimmerButton } from "@/components/ui/shimmer-button";
import { BlurFade } from "@/components/ui/blur-fade";
import { DotPattern } from "@/components/ui/dot-pattern";
import { Marquee } from "@/components/ui/marquee";
import Tarifs from "@/components/marketing/Tarifs";
import { PLANS, geoGrid, getGridStatus } from "@/lib/data";
import GainSimulator from "@/components/marketing/GainSimulator";
import Bandeau from "@/components/Bandeau";
import EntetePublic from "@/components/EntetePublic";
import { AgendaIcon, PhoneIcon, PinIcon, StarIcon } from "@/components/icons";
import { donneesAccueil } from "@/lib/donneesStructurees";
import { adresse, type Langue } from "@/lib/langue";
import { ACCUEIL } from "@/lib/textes/accueil";

const ICONES_DOULEURS = [
  <AgendaIcon key="temps" />,
  <StarIcon key="avis" />,
  <PinIcon key="carte" />,
];

/** La page d'accueil, en français et en anglais. Les mots sont dans lib/textes/accueil.tsx. */
export default function Accueil({ langue }: { langue: Langue }) {
  const t = ACCUEIL[langue];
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
          __html: JSON.stringify(donneesAccueil(langue)).replace(/</g, "\\u003c"),
        }}
      />
      {/* ---------------- 1. En-tête ---------------- */}
      <EntetePublic page="/" langue={langue} />

      {/* ---------------- 2. Zone héros ---------------- */}
      <section className="lp-hero">
        <DotPattern
          className="lp-dots [mask-image:radial-gradient(400px_circle_at_center,white,transparent)]"
          width={22}
          height={22}
          cr={1}
        />
        <BlurFade delay={0.05} inView>
          <h1 className="lp-h1">{t.h1}</h1>
        </BlurFade>
        <BlurFade delay={0.12} inView>
          <p className="lp-sub">{t.sousTitre}</p>
        </BlurFade>
        <BlurFade delay={0.2} inView>
          {/* Le bandeau répète les mots pour tourner sans fin : un lecteur d'écran
              lit la liste, une seule fois. */}
          <ul className="sr-only">
            {t.mots.map((mot) => (
              <li key={mot}>{mot}</li>
            ))}
          </ul>
          <Marquee aria-hidden pauseOnHover className="lp-mots [--duration:18s] [--gap:0.6rem]">
            {t.mots.map((mot) => (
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
                {t.essai}
              </ShimmerButton>
            </Link>
            <Link href="#tarifs" className="lp-btn-ghost">
              {t.voirTarifs}
            </Link>
          </div>
          {/* Deux clauses insécables, séparées par l'espacement et non par un
              caractère. « clic » se retrouvait seul sur une deuxième ligne ;
              un point médian aurait alors ouvert cette ligne, ou pendu au bout
              de la précédente. L'écart fait le même travail sans jamais se
              retrouver au mauvais endroit. */}
          <p className="lp-reassure">
            {t.rassurer.map((mot) => (
              <span key={mot}>{mot}</span>
            ))}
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
            <p className="lp-label">{t.probleme.etiquette}</p>
            <h2 className="lp-h2">{t.probleme.titre}</h2>
            <p className="lp-lede">{insecables(t.probleme.texte)}</p>
          </div>
        </BlurFade>

        <div className="lp-pains">
          {t.douleurs.map((p, i) => (
            <BlurFade key={p.t} delay={0.12 + i * 0.07} inView>
              <div className="lp-pain">
                <span className="pb-pastille" aria-hidden="true">
                  {ICONES_DOULEURS[i]}
                </span>
                <h3 className="lp-pain-t">{insecables(p.t)}</h3>
                <p className="lp-pain-d">{p.d}</p>
              </div>
            </BlurFade>
          ))}
        </div>

        <BlurFade delay={0.15} inView>
          <div className="lp-grid-demo">
            <p className="dg-mot">{t.grille.exemple}</p>
            <h3 className="lp-grid-kw">{t.grille.recherche}</h3>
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
                    {ordinal(p.position, langue)}
                  </span>
                </div>
              ))}
            </div>
            <div className="lp-grid-legend">
              <span><i style={{ background: "var(--rank-top1)" }} />{t.grille.legende[0]}</span>
              <span><i style={{ background: "var(--status-warn)" }} />{t.grille.legende[1]}</span>
              <span><i style={{ background: "var(--status-bad)" }} />{t.grille.legende[2]}</span>
            </div>
            <p className="lp-grid-note">{t.grille.note(visibles, geoGrid.points.length)}</p>
          </div>
        </BlurFade>

        <BlurFade delay={0.25} inView>
          <div className="lp-inline-cta">
            <div>
              <h3 className="lp-inline-t">{insecables(t.audit.titre)}</h3>
              <div className="lp-inline-d">{t.audit.texte}</div>
            </div>
            <Link href={adresse("/audit", langue)} className="lp-btn btn-blanc">
              {t.audit.bouton}
            </Link>
          </div>
        </BlurFade>
      </section>

      {/* ---------------- Métiers ---------------- */}
      <section className="lp-marquee-wrap">
        <Marquee pauseOnHover className="[--duration:32s]">
          {t.metiers.map((metier) => (
            <span key={metier} className="lp-trade">
              {metier}
            </span>
          ))}
        </Marquee>
        <p className="lp-marquee-note">{t.metiersNote}</p>
      </section>

      {/* ---------------- 4. Fonctionnalités ---------------- */}
      <section className="lp-section" id="fonctionnalites">
        <BlurFade delay={0.05} inView>
          <p className="lp-label">{t.fonctions.etiquette}</p>
          <h2 className="lp-h2">{insecables(t.fonctions.titre)}</h2>
        </BlurFade>
        <div className="lp-features">
          {t.fonctions.liste.map((f, i) => (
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
            etiquette={t.telephone.etiquette}
            titre={t.telephone.titre}
            texte={insecables(t.telephone.texte)}
          />
        </BlurFade>
      </section>

      {/* ---------------- Simulateur ---------------- */}
      <section className="lp-section">
        <BlurFade delay={0.05} inView>
          <p className="lp-label">{insecables(t.calcul.etiquette)}</p>
          <h2 className="lp-h2">{t.calcul.titre}</h2>
          <p className="lp-lede">{insecables(t.calcul.texte)}</p>
        </BlurFade>
        <BlurFade delay={0.15} inView>
          <GainSimulator planAmount={PLANS[0].amount} langue={langue} />
        </BlurFade>
        <BlurFade delay={0.15} inView>
          <div className="lp-inline-cta">
            <div>
              <h3 className="lp-inline-t">{t.commencer.titre}</h3>
              <div className="lp-inline-d">{t.commencer.texte}</div>
            </div>
            <Link href="/onboarding" className="lp-btn btn-blanc">
              {t.commencer.bouton}
            </Link>
          </div>
        </BlurFade>
      </section>

      {/* ---------------- 6. Tarifs ---------------- */}
      <section className="lp-section" id="tarifs">
        <BlurFade delay={0.05} inView>
          <p className="lp-label">{t.tarifs.etiquette}</p>
          <h2 className="lp-h2">{t.tarifs.titre}</h2>
          <p className="lp-lede">{t.tarifs.textes[0]}</p>
          <p className="lp-lede">{t.tarifs.textes[1]}</p>
        </BlurFade>

        <Tarifs langue={langue} />
      </section>

      {/* ---------------- 7. FAQ ---------------- */}
      <section className="lp-section">
        <BlurFade delay={0.05} inView>
          <p className="lp-label">{t.questions.etiquette}</p>
          <h2 className="lp-h2">{t.questions.titre}</h2>
        </BlurFade>
        <div className="lp-faq">
          {t.questions.liste.map((f, i) => (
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
          <h2 className="lp-final-h">{t.fin.titre}</h2>
          <p className="lp-final-p">{t.fin.texte}</p>
          <Link href="/onboarding" className="lp-btn btn-blanc">
            {t.essai}
          </Link>
          <p className="lp-reassure">{t.fin.rassurer}</p>
        </BlurFade>
      </section>

      <PiedDePage langue={langue} />
    </div>
  );
}
