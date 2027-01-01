import type { ReactNode } from "react";
import { PLANS } from "@/lib/data";
import { PhoneIcon } from "./icons";

interface BandeauProps {
  icone: ReactNode;
  titre: string;
  texte: string;
  children?: ReactNode;
}

const PRIX = PLANS.find((p) => p.id === "professionnel")!.amount;

/** Tête mauve d'un écran : ce qu'il y a à savoir, avant le détail. */
export default function Bandeau({ icone, titre, texte, children }: BandeauProps) {
  return (
    <div className="dg-tete">
      <span className="pb-icone" aria-hidden="true">
        {icone}
      </span>
      <h2 className="pb-titre">{titre}</h2>
      <p className="pb-texte">{texte}</p>
      {children}
    </div>
  );
}

/** Le même bandeau, sur un écran réservé à la formule Professionnel. */
export function OffreProfessionnel(props: Omit<BandeauProps, "children">) {
  return (
    <Bandeau {...props}>
      <a className="btn pb-bouton" href="/abonnement">
        Voir la formule Professionnel
      </a>
      <p className="pb-prix">{PRIX} CHF par mois. Vous arrêtez quand vous voulez.</p>
      {/* Sous le prix, et non au-dessus : il n'est pas encore inclus. */}
      <div className="pb-bientot">
        <span className="pb-icone" aria-hidden="true">
          <PhoneIcon />
        </span>
        <div>
          <p className="pb-etiquette">Bientôt</p>
          <h3>Un assistant répond à votre téléphone</h3>
          <p>
            Vous êtes en plein travail&nbsp;? Il répond, note le rendez-vous et vous alerte par SMS.
          </p>
        </div>
      </div>
    </Bandeau>
  );
}

export function Etapes({ etapes }: { etapes: { titre: string; texte: string }[] }) {
  return (
    <div className="card">
      <h3 className="pb-sous-titre">Comment ça se passe</h3>
      <ol className="pb-etapes">
        {etapes.map((e, i) => (
          <li key={e.titre}>
            <span className="pg-numero" aria-hidden="true">
              {i + 1}
            </span>
            <div>
              <h4>{e.titre}</h4>
              <p>{e.texte}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
