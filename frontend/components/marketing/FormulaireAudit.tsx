import Bandeau from "@/components/Bandeau";
import EntetePublic from "@/components/EntetePublic";
import PiedDePage from "@/components/PiedDePage";
import { SearchIcon } from "@/components/icons";
import { insecables } from "@/lib/format";
import type { Langue } from "@/lib/langue";
import { AUDIT } from "@/lib/textes/audit";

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
  langue,
}: {
  nom?: string;
  ville?: string;
  metier?: string;
  erreur?: string;
  langue: Langue;
}) {
  const t = AUDIT[langue].formulaire;
  return (
    <div className="lp">
    <EntetePublic page="/audit" langue={langue} />
    <main className="audit">
      <Bandeau
        page
        icone={<SearchIcon />}
        etiquette={t.etiquette}
        titre={insecables(t.titre)}
        texte={t.texte}
      />

      {erreur ? (
        <p className="ob-erreur" role="alert">
          {insecables(erreur)}
        </p>
      ) : null}

      <form method="get" className="card da-form">
          <label className="field-label" htmlFor="nom">{t.nom}</label>
          <input
            id="nom"
            className="field-control"
            name="nom"
            required
            defaultValue={nom}
            placeholder="SOS Home Sàrl"
            autoComplete="organization"
          />

          <label className="field-label" htmlFor="ville">{t.ville}</label>
          <input
            id="ville"
            className="field-control"
            name="ville"
            required
            defaultValue={ville}
            placeholder={t.villeExemple}
            autoComplete="address-level2"
          />

          <label className="field-label" htmlFor="metier">{t.metier}</label>
          <input
            id="metier"
            className="field-control"
            name="metier"
            required
            maxLength={50}
            defaultValue={metier}
            placeholder={t.metierExemple}
          />
          {/* Le métier importe plus que le nom : personne ne cherche une
              entreprise par sa raison sociale, on cherche un métier près de
              chez soi. Il était facultatif, et l'audit cherchait alors le
              premier mot du nom. */}

        <button type="submit" className="btn">
          {t.bouton}
        </button>
      </form>

      <p className="audit-legal">{insecables(t.mention)}</p>
    </main>
    <PiedDePage langue={langue} />
    </div>
  );
}
