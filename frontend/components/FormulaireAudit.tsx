import Bandeau from "@/components/Bandeau";
import EntetePublic from "@/components/EntetePublic";
import PiedDePage from "@/components/PiedDePage";
import { SearchIcon } from "@/components/icons";

/**
 * Le formulaire d'entrée de l'audit public.
 *
 * POURQUOI UN FORMULAIRE HTML NU, SANS JAVASCRIPT
 *
 * Un `method="get"` recharge la page avec les paramètres dans l'URL. Cela
 * donne gratuitement ce qu'un formulaire piloté par JavaScript devrait
 * reconstruire : une adresse partageable, un retour arrière qui fonctionne,
 * une impression fidèle, et un audit qu'un commercial peut envoyer par message
 * à son prospect.
 *
 * C'est aussi ce qui permet à la page de rester un composant serveur, donc de
 * faire le relevé sans exposer la moindre clé.
 *
 * CE QU'IL N'Y A PAS, ET C'EST VOLONTAIRE
 *
 * Aucune adresse e-mail demandée. Réclamer un contact avant de montrer le
 * résultat transformerait l'audit en appât, et l'artisan qui repart sans
 * réponse garderait le souvenir d'une page qui lui a pris quelque chose. On
 * montre d'abord.
 */
export default function FormulaireAudit({
  nom = "",
  ville = "",
  metier = "",
  erreur,
}: {
  nom?: string;
  ville?: string;
  metier?: string;
  erreur?: string;
}) {
  return (
    <div className="lp">
    <EntetePublic />
    <main className="audit">
      <Bandeau
        page
        icone={<SearchIcon />}
        etiquette="Audit SEO local et Google Maps"
        titre="Où vous trouve-t-on, quartier par quartier&nbsp;?"
        texte="Gratuit, sans compte. Votre position mesurée en direct sur Google, puis trois questions posées à l'IA."
      />

      {erreur ? (
        <p className="ob-erreur" role="alert">
          {erreur}
        </p>
      ) : null}

      <form method="get" className="card da-form">
          <label className="field-label" htmlFor="nom">Nom de votre entreprise</label>
          <input
            id="nom"
            className="field-control"
            name="nom"
            required
            defaultValue={nom}
            placeholder="SOS Home Sàrl"
            autoComplete="organization"
          />

          <label className="field-label" htmlFor="ville">Ville</label>
          <input
            id="ville"
            className="field-control"
            name="ville"
            required
            defaultValue={ville}
            placeholder="Genève"
            autoComplete="address-level2"
          />

          <label className="field-label" htmlFor="metier">Votre métier</label>
          <input
            id="metier"
            className="field-control"
            name="metier"
            required
            maxLength={50}
            defaultValue={metier}
            placeholder="plombier"
          />
          {/* Le métier importe plus que le nom : personne ne cherche une
              entreprise par sa raison sociale, on cherche un métier près de
              chez soi. Il était facultatif, et l'audit cherchait alors le
              premier mot du nom. */}

        <button type="submit" className="btn">
          Voir ma position
        </button>
      </form>

      <p className="audit-legal">
        Seul Google décide du classement&nbsp;: personne ne peut vous garantir une place. Ce relevé
        mesure votre position aujourd&apos;hui.
      </p>
    </main>
    <PiedDePage />
    </div>
  );
}
