import Link from "next/link";
import type { Controle, Diagnostic } from "@/lib/diagnostic";
import { PLANS, formatPrix } from "@/lib/data";
import { etablirOffre } from "@/lib/offre";
import { jourFr } from "@/lib/programme";

const NOM = Object.fromEntries(PLANS.map((p) => [p.id, p.name]));

/** Ses chiffres à gauche, notre travail à droite, puis le prix et un seul bouton. */
export default function PourquoiAbonner({
  diagnostic: d,
  controles,
}: {
  diagnostic: Diagnostic;
  controles: Controle[];
}) {
  const offre = etablirOffre(d, controles);
  if (!offre) return null;
  const { lignes, conseil, enPlus, pourquoi } = offre;
  const { abonne, essaiFin } = d.compte;

  return (
    <section className="of" aria-labelledby="of-titre">
      <h3 id="of-titre" className="of-titre">
        {abonne ? "Ce qu'Essentiel ajoute" : "Laissez-nous faire"}
      </h3>
      <p className="of-intro">
        {abonne
          ? "Ce que votre formule ne mesure pas encore."
          : "Vous avez un métier. Voici ce que nous prenons en charge, point par point."}
      </p>

      <ul className="of-lignes">
        {lignes.map((l) => (
          <li key={l.theme}>
            <h4 className="of-theme">{l.theme}</h4>
            <p className="of-avant">
              <span>Aujourd&apos;hui</span>
              {l.aujourdhui}
            </p>
            <p className="of-apres">
              <span>{abonne ? "Avec Essentiel" : "Avec nous"}</span>
              {l.nous}
            </p>
            {!abonne && (
              <p className="of-formule">
                {l.plan === "basique" ? "Dès Basique" : `Avec ${NOM[l.plan]}`}
              </p>
            )}
          </li>
        ))}
      </ul>

      <div className="of-conseil">
        <p className="of-conseil-titre">Notre conseil : {conseil.name}</p>
        <p className="of-prix">
          <b>{conseil.amount} CHF</b> par mois, soit{" "}
          {abonne
            ? `${enPlus} CHF de plus que votre formule`
            : `${formatPrix(Math.round((conseil.amount * 100) / 30))} CHF par jour`}
        </p>
        <p>{pourquoi}</p>
        <p>
          Un seul client de plus par mois suffit à payer {abonne ? "la différence" : "l'abonnement"},
          s&apos;il vous rapporte {enPlus} CHF.
        </p>
        <Link href="/abonnement" className="btn of-bouton">
          {abonne ? `Passer à ${conseil.name}` : "Choisir ma formule"}
        </Link>
        <p className="of-note">
          {essaiFin &&
            `Votre essai gratuit finit le ${jourFr(new Date(essaiFin))}. Ensuite, les demandes d'avis et les relevés s'arrêtent, sauf si vous choisissez une formule. `}
          Au mois, vous arrêtez quand vous voulez. Votre fiche et vos avis restent à vous.
        </p>
      </div>
    </section>
  );
}
