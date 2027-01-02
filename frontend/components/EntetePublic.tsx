import Link from "next/link";
import { adresse, type Langue, type PageTraduite } from "@/lib/langue";
import Logo from "./Logo";

interface EntetePublicProps {
  /** La page affichée, si elle existe aussi dans l'autre langue : ajoute « EN » ou « FR ». */
  page?: PageTraduite;
  langue?: Langue;
  /**
   * Masque le lien « Connexion » sur la page de connexion elle-même : un lien
   * vers la page où l'on se trouve déjà n'aide personne et fait douter.
   */
  masquerConnexion?: boolean;
}

const TEXTES = {
  fr: {
    accueil: "Accueil MapArtisans",
    fonctions: "Fonctionnalités",
    tarifs: "Tarifs",
    connexion: "Connexion",
    essai: "Essai gratuit",
  },
  en: {
    accueil: "MapArtisans home",
    fonctions: "Features",
    tarifs: "Prices",
    connexion: "Log in",
    essai: "Free trial",
  },
};

/** Écrit dans la langue de celui qui le cherche, pas dans celle de la page. */
const VERS = {
  fr: { autre: "en", sigle: "EN", lu: "This page in English" },
  en: { autre: "fr", sigle: "FR", lu: "Cette page en français" },
} as const;

/**
 * En-tête commun à toutes les pages publiques.
 *
 * POURQUOI IL EST PARTAGÉ
 *
 * La page d'accueil portait une navigation complète ; connexion, inscription et
 * pages légales n'affichaient qu'un logo seul, centré. La différence était
 * visible et coûteuse : arrivé sur la connexion, on ne pouvait plus revenir aux
 * tarifs ni aux fonctionnalités sans retaper l'adresse. Une page nue se lit
 * aussi comme une page inachevée, juste avant de saisir un mot de passe.
 *
 * Le tableau de bord garde son propre en-tête (TopBar) : il s'adresse à un
 * client connecté, pas à un visiteur, et lui proposer « Essai gratuit » serait
 * absurde.
 */
export default function EntetePublic({
  page,
  langue = "fr",
  masquerConnexion = false,
}: EntetePublicProps) {
  // Ailleurs que sur l'accueil, `#tarifs` seul ne mène nulle part.
  const accueil = adresse("/", langue);
  const prefixe = page === "/" ? "" : accueil;
  const t = TEXTES[langue];
  const vers = VERS[langue];

  return (
    <header className="lp-nav">
      {/* Barre pleine largeur, contenu centré et borné.
          Sans ce conteneur interne, l'en-tête héritait de la largeur de son
          parent — 460 px sur les pages d'inscription et de connexion — et son
          contenu débordait du fond blanc : le bouton « Essai gratuit »
          flottait à côté de la barre au lieu d'être dedans. */}
      <div className="lp-nav-inner">
      <Link href={accueil} aria-label={t.accueil}>
        <Logo className="lp-logo" taille={1.25} />
      </Link>
      <nav className="lp-nav-links">
        <Link href={`${prefixe}#fonctionnalites`}>{t.fonctions}</Link>
        <Link href={`${prefixe}#tarifs`}>{t.tarifs}</Link>
      </nav>
      <div className="lp-nav-actions">
        {page && (
          <Link
            href={adresse(page, vers.autre)}
            hrefLang={vers.autre}
            lang={vers.autre}
            aria-label={`${vers.sigle} : ${vers.lu}`}
            className="lp-nav-login lp-nav-langue"
          >
            {vers.sigle}
          </Link>
        )}
        {masquerConnexion ? null : (
          <Link href="/connexion" className="lp-nav-login">
            {t.connexion}
          </Link>
        )}
        <Link href="/onboarding" className="lp-nav-cta">
          {t.essai}
        </Link>
      </div>
      </div>
    </header>
  );
}
