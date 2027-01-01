import type { Metadata } from "next";
import PageLegale from "@/components/PageLegale";
import { PLANS, REMISE_ANNUELLE, formatPrix, prixCentimes } from "@/lib/data";
import { identiteEditeur } from "@/lib/legal";
import { DELAI_IMPAYE_JOURS } from "@/lib/server/essai";

/**
 * Rendu à CHAQUE requête, jamais figé à la construction.
 *
 * Cette page lit l'identité de l'éditeur dans les variables d'environnement.
 * Elles sont fournies au conteneur à l'EXÉCUTION, pas au moment du `next build`
 * qui tourne dans l'image Docker : une page prérendue les verrait toutes vides
 * et afficherait « Page incomplète » quelle que soit la configuration du
 * serveur — ce qui est exactement ce qui s'est produit.
 *
 * Le coût est nul : une page légale est consultée quelques fois par mois.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Conditions générales — MapArtisans",
  description: "Conditions de vente et d'utilisation du service.",
  robots: { index: false, follow: true },
};

/**
 * Conditions générales.
 *
 * CE DOCUMENT DOIT ÊTRE RELU PAR UN JURISTE AVANT LA PREMIÈRE VENTE.
 *
 * Ce qui est écrit ici est exact sur les FAITS — prix, durée d'essai,
 * résiliation, ce que le service fait et ne fait pas — parce que ces éléments
 * se lisent dans le code. Les CLAUSES, elles, engagent contractuellement :
 * limitation de responsabilité, droit applicable, for juridique. Un modèle
 * recopié depuis un autre site engage sur des termes que personne n'a
 * vérifiés.
 *
 * Les prix viennent de PLANS : les recopier ici les laisserait diverger de la
 * page de tarifs, et une contradiction entre les deux se règle toujours en
 * faveur du client.
 */
export default function CgvPage() {
  const e = identiteEditeur();

  return (
    <PageLegale
      titre="Conditions générales"
      enTete="Ce à quoi vous vous engagez, ce à quoi nous nous engageons."
    >
      <div className="legal-alerte legal-alerte-info" role="note">
        <strong>Document à faire relire.</strong> Les faits commerciaux ci-dessous sont exacts.
        Les clauses juridiques — responsabilité, droit applicable, for — doivent être validées
        par un juriste avant la première vente.
      </div>

      <h2 className="legal-h2">1. Objet</h2>
      <p>
        MapArtisans est un service en ligne d&apos;assistance à la visibilité sur Google Maps
        pour les entreprises locales. Il envoie une demande d&apos;avis
        aux clients que l&apos;artisan indique avoir servis, mesure ses positions et lui adresse
        un rapport hebdomadaire. Selon la formule, il répond aux questions des clients par un
        assistant virtuel et prépare des publications, mises en ligne après accord.
      </p>
      <p>
        L&apos;éditeur lit les avis et publie les réponses lorsque le client l&apos;a ajouté comme
        gestionnaire de sa fiche Google. Sinon, le client copie l&apos;avis dans son tableau de bord
        et publie lui-même la réponse proposée.
      </p>

      <h2 className="legal-h2">2. Ce que le service ne garantit pas</h2>
      <p>
        <strong>Aucune position sur Google n&apos;est garantie.</strong> Le classement dépend de
        l&apos;algorithme de Google, des concurrents et du lieu depuis lequel la recherche est
        faite — trois éléments que l&apos;éditeur ne contrôle pas.
      </p>
      <p>
        Le service s&apos;engage sur le travail effectué&nbsp;: demandes d&apos;avis envoyées,
        positions relevées, rapport envoyé. Pas sur le résultat obtenu.
      </p>

      <p>
        L&apos;assistant virtuel répond automatiquement, à partir de ce que l&apos;entreprise lui a
        appris et de son site. Il peut se tromper&nbsp;: ses réponses n&apos;engagent pas l&apos;éditeur,
        et une demande de rendez-vous n&apos;est ferme qu&apos;une fois confirmée par
        l&apos;entreprise. Il se présente toujours comme un assistant virtuel.
      </p>

      <h2 className="legal-h2">3. Formules et prix</h2>
      <div className="legal-table-wrap">
        <table className="legal-table">
          <thead>
            <tr>
              <th>Formule</th>
              <th>Prix par mois</th>
              <th>Prix par an (-{REMISE_ANNUELLE} %)</th>
              <th>Établissements</th>
            </tr>
          </thead>
          <tbody>
            {PLANS.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td>{formatPrix(prixCentimes(p, "mois"))} CHF</td>
                <td>{formatPrix(prixCentimes(p, "an"))} CHF</td>
                <td>{p.maxProfiles}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Au mois, le prix est payé au début de chaque mois. À l&apos;année, il est payé en une fois
        pour douze mois, puis à chaque date anniversaire. L&apos;abonnement se renouvelle seul
        jusqu&apos;à sa résiliation.
      </p>
      <p>
        Prix en francs suisses, quel que soit le pays du client — l&apos;éditeur est suisse et
        facture dans sa devise.
        {!e?.ide && " L'éditeur n'étant pas assujetti à la TVA, aucune TVA n'est facturée."}
      </p>

      <h2 className="legal-h2">4. Essai gratuit</h2>
      <p>
        Quatorze jours, pour la formule Basique seulement, sans carte bancaire. À l&apos;issue de
        l&apos;essai, aucun prélèvement n&apos;a lieu sans une souscription explicite. Souscrire
        Basique pendant l&apos;essai demande une carte&nbsp;: le premier prélèvement a lieu à la fin des
        jours gratuits.
      </p>
      <p>
        Les formules Essentiel et Professionnel n&apos;ont pas d&apos;essai&nbsp;: le premier mois, ou
        la première année, est payé à la souscription.
      </p>

      <h2 className="legal-h2">5. Résiliation et non-paiement</h2>
      <p>
        À tout moment depuis les réglages du compte, sans préavis ni frais de sortie.
        L&apos;abonnement reste actif jusqu&apos;à la fin du mois ou de l&apos;année déjà réglés.
        Aucun remboursement au prorata n&apos;est prévu.
      </p>
      <p>
        Lors d&apos;un changement de formule, la nouvelle est payée immédiatement, moins la part non
        utilisée de l&apos;ancienne. Si cette part dépasse le nouveau prix, elle est déduite des
        paiements suivants.
      </p>
      <p>
        Lorsqu&apos;un paiement est refusé, le client en est averti par e-mail et dispose de{" "}
        {DELAI_IMPAYE_JOURS} jours pour le régler. Passé ce délai, tous les services
        s&apos;arrêtent, y compris le travail fait sur sa fiche Google et ses réseaux sociaux. Ses
        données sont conservées, et les services reprennent dès le paiement.
      </p>

      <h2 className="legal-h2">6. Accès à votre fiche Google</h2>
      <p>
        Votre fiche est retrouvée par son nom et sa ville, à partir des données publiques de
        Google Maps. Aucun mot de passe Google n&apos;est demandé.
      </p>
      <p>
        Si vous connectez ensuite votre compte Google, l&apos;accès se fait par l&apos;API
        officielle de Google, après votre consentement explicite, et peut être révoqué à tout moment depuis votre compte Google. L&apos;éditeur
        n&apos;utilise aucun moyen d&apos;accès détourné.
      </p>
      <p>
        Vous restez seul titulaire de votre fiche. En cas de résiliation, elle reste intacte&nbsp;:
        les avis et réponses publiés y demeurent.
      </p>
      <p>
        Toutes les formules comprennent, une seule fois et dès le premier mois payé, la création
        de votre fiche Google, ou sa mise à jour si elle existe déjà&nbsp;: catégorie, adresse ou zone
        desservie, horaires, téléphone, site, services, description, et les photos que vous
        fournissez.
      </p>
      <p>
        Avec la formule Professionnel, et dès le premier mois payé, l&apos;éditeur gère votre
        fiche toute l&apos;année, crée ou gère votre page Facebook et votre compte Instagram, et y
        met en ligne une publication par semaine.
      </p>
      <p>
        Vous donnez pour cela à l&apos;éditeur un accès de gestionnaire, jamais un mot de passe,
        et rien n&apos;est publié sans votre accord. Ces comptes vous appartiennent. La validation d&apos;une nouvelle fiche est faite par Google, qui peut vous demander une
        vidéo ou un document et peut la refuser.
      </p>

      <h2 className="legal-h2">7. Contenu généré</h2>
      <p>
        Les réponses aux avis sont rédigées automatiquement et vous sont envoyées par e-mail.{" "}
        <strong>Aucune réponse ne part sans votre accord</strong>, que l&apos;avis soit bon ou
        mauvais.
      </p>
      <p>
        Ces réponses sont publiées en votre nom et vous en restez responsable. Vous pouvez les
        modifier ou les supprimer depuis votre fiche à tout moment.
      </p>

      <h2 className="legal-h2">8. Vos obligations</h2>
      <ul className="legal-liste">
        <li>Fournir des informations exactes sur votre entreprise.</li>
        <li>N&apos;indiquer que des clients réellement et récemment servis, et tous, sans tri.</li>
        <li>Être titulaire de la fiche Google que vous connectez, ou dûment mandaté.</li>
        <li>Ne pas utiliser le service pour solliciter des avis en contrepartie ou de manière sélective — cela est interdit par Google et entraîne la résiliation.</li>
      </ul>

      <h2 className="legal-h2">9. Disponibilité</h2>
      <p>
        Le service est fourni sans garantie de disponibilité continue. Des interruptions peuvent
        survenir pour maintenance ou du fait de prestataires tiers, notamment Google, dont
        dépendent la lecture des avis et la publication des réponses.
      </p>

      <h2 className="legal-h2">10. Droit applicable</h2>
      <p>
        Droit suisse. For juridique au siège de l&apos;éditeur, sous réserve des dispositions
        impératives protégeant le consommateur.
      </p>

      <h2 className="legal-h2">11. Contact</h2>
      <p>
        {e ? (
          <>
            Pour toute question&nbsp;: <a href={`mailto:${e.email}`}>{e.email}</a>
          </>
        ) : (
          "Voir les coordonnées dans les mentions légales."
        )}
      </p>
    </PageLegale>
  );
}
