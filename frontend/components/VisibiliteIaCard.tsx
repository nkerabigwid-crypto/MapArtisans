import type { EtatVisibiliteIa } from "@/lib/data";

const EMPECHEMENT: Record<NonNullable<EtatVisibiliteIa["empechement"]>, string> = {
  ville: "Il manque la ville de votre établissement : sans elle, nous ne pouvons pas poser la question à l'IA. Écrivez-nous, nous l'ajoutons.",
  metier:
    "Ajoutez un mot-clé plus bas, par exemple « tapissier Sion » : nous demanderons à l'IA qui elle conseille pour ce métier.",
  nom: "Non mesurable : le nom de votre entreprise ne contient que votre métier et votre ville. Impossible de savoir si l'IA parle de vous ou du métier en général.",
};

function nomDuMois(mois: string): string {
  return new Date(`${mois}-15T12:00:00Z`).toLocaleDateString("fr-CH", {
    month: "long",
    year: "numeric",
  });
}

/**
 * « Visibilité IA » : combien de fois l'IA cite l'entreprise, mois par mois.
 *
 * Le nom de la fonction ne contient pas « ChatGPT » : OpenAI interdit d'utiliser
 * ses marques dans le nom d'un produit. Le dire dans la phrase est permis.
 */
export default function VisibiliteIaCard({ etat }: { etat: EtatVisibiliteIa }) {
  const [actuel, precedent] = etat.mois;

  return (
    <>
      <div className="section-label">Visibilité IA</div>

      {!actuel && (
        <div className="card">
          <p className="ia-note">
            {etat.empechement
              ? EMPECHEMENT[etat.empechement]
              : "Nous demandons à l'IA qui elle conseille dans votre métier et votre ville. Votre premier résultat arrive ici sous 24 heures."}
          </p>
        </div>
      )}

      {actuel && (
        <div className="card rank-hero">
          <div className="num">
            {actuel.citations} fois sur {actuel.total}
          </div>
          <div className="label">l&apos;IA vous a cité · {nomDuMois(actuel.mois)}</div>
          <p className="rank-evolution">
            {precedent
              ? `En ${nomDuMois(precedent.mois)} : ${precedent.citations} fois sur ${precedent.total}.`
              : "Premier mois de mesure. Nous reposons ces questions chaque semaine."}
          </p>

          <table className="historique-table ia-questions">
            <thead>
              <tr>
                <th scope="col">Dernières questions posées</th>
                <th scope="col">Cité ?</th>
              </tr>
            </thead>
            <tbody>
              {etat.dernieres.map((d) => (
                <tr key={d.question}>
                  <td>{d.question}</td>
                  <td className={d.citee ? "ia-oui" : "ia-non"}>{d.citee ? "oui" : "non"}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <p className="ia-note">
            Questions posées à l&apos;IA d&apos;OpenAI, l&apos;éditeur de ChatGPT, sans jamais
            donner votre nom. Elle change de réponse d&apos;une fois à l&apos;autre : regardez le
            total du mois, pas une réponse isolée.
          </p>
          <p className="ia-note">
            Dans nos essais, elle consulte souvent les annuaires comme local.ch. Gardez-y les mêmes
            nom, adresse et téléphone que sur votre fiche Google.
          </p>
        </div>
      )}

      {etat.mois.length > 1 && (
        <details className="card historique" open>
          <summary>Vos {etat.mois.length} derniers mois</summary>
          <table className="historique-table">
            <thead>
              <tr>
                <th scope="col">Mois</th>
                <th scope="col">Cité par l&apos;IA</th>
              </tr>
            </thead>
            <tbody>
              {etat.mois.map((m) => (
                <tr key={m.mois}>
                  <td>{nomDuMois(m.mois)}</td>
                  <td>
                    {m.citations} fois sur {m.total}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </>
  );
}
