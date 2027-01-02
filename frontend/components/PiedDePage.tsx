import Link from "next/link";
import Logo from "@/components/Logo";
import { adresse, type Langue } from "@/lib/langue";

const TEXTES = {
  fr: {
    resume:
      "Référencement local sur Google Maps : vos avis et votre position. Suisse, France, Belgique, Luxembourg, Canada, Monaco.",
    liens: "Liens de pied de page",
    produit: "Le produit",
    fonctions: "Fonctionnalités",
    tarifs: "Tarifs",
    questions: "Questions fréquentes",
    compte: "Votre compte",
    creer: "Créer un compte",
    connexion: "Se connecter",
    abonnement: "Abonnement",
    informations: "Informations",
    mentions: "Mentions légales",
    donnees: "Protection des données",
    conditions: "Conditions générales",
    edite: "Édité en Suisse",
    google: "Données Google obtenues par l'API officielle, avec votre consentement.",
  },
  // « (in French) » : ces pages-là ne sont pas traduites.
  en: {
    resume:
      "Local SEO on Google Maps: your reviews and your position. Switzerland, France, Belgium, Luxembourg, Canada, Monaco.",
    liens: "Footer links",
    produit: "The product",
    fonctions: "Features",
    tarifs: "Prices",
    questions: "FAQ (in\u00a0French)",
    compte: "Your account (in\u00a0French)",
    creer: "Create an account",
    connexion: "Log in",
    abonnement: "Subscription",
    informations: "Information (in\u00a0French)",
    mentions: "Legal notice",
    donnees: "Data protection",
    conditions: "Terms and conditions",
    edite: "Published in Switzerland",
    google: "Google data obtained through the official API, with your consent.",
  },
};

/**
 * Pied de page.
 *
 * Structuré en colonnes plutôt qu'en une ligne de liens : le pied de page est
 * l'endroit où l'on cherche ce qu'on n'a pas trouvé ailleurs — les conditions,
 * la façon de nous joindre, ce que fait le produit. Une liste à plat de huit
 * liens ne se lit pas.
 *
 * Les pages légales y figurent obligatoirement : la loi exige qu'on puisse
 * identifier le fournisseur, et une page que personne ne trouve ne remplit pas
 * cette obligation.
 */
export default function PiedDePage({ langue = "fr" }: { langue?: Langue }) {
  const t = TEXTES[langue];
  const accueil = adresse("/", langue);
  return (
    <footer className="pdp">
      <div className="pdp-haut">
        <div className="pdp-marque">
          <Logo taille={1.2} />
          <p className="pdp-baseline">
            {t.resume}
          </p>
        </div>

        <nav className="pdp-colonnes" aria-label={t.liens}>
          <div className="pdp-col">
            <h3 className="pdp-titre">{t.produit}</h3>
            <Link href={`${accueil}#fonctionnalites`}>{t.fonctions}</Link>
            <Link href={`${accueil}#tarifs`}>{t.tarifs}</Link>
            <Link href="/questions">{t.questions}</Link>
          </div>

          <div className="pdp-col">
            <h3 className="pdp-titre">{t.compte}</h3>
            <Link href="/onboarding">{t.creer}</Link>
            <Link href="/connexion">{t.connexion}</Link>
            <Link href="/abonnement">{t.abonnement}</Link>
          </div>

          <div className="pdp-col">
            <h3 className="pdp-titre">{t.informations}</h3>
            <Link href="/mentions-legales">{t.mentions}</Link>
            <Link href="/confidentialite">{t.donnees}</Link>
            <Link href="/cgv">{t.conditions}</Link>
          </div>
        </nav>
      </div>

      <div className="pdp-bas">
        {/* « Édité en Suisse » : la mention précédente accolait le nom de la marque
            au pays, ce qui se lisait comme une limite de marché. C'est le pays de
            l'éditeur, pas celui des clients — six pays francophones sont servis,
            et un artisan belge ou québécois qui croit le service réservé à la
            Suisse referme la page. */}
        <span>MapArtisans · {t.edite}</span>
        {/* Cette mention n'est pas décorative : le dossier d'accès à l'API
            Google demande de préciser comment les données sont obtenues, et
            un visiteur qui se demande si l'outil est légitime la cherche. */}
        <span className="pdp-mention">
          {t.google}
        </span>
      </div>
    </footer>
  );
}
