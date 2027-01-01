import type { ReactNode } from "react";
import { PLANS } from "@/lib/data";
import { PhoneIcon } from "./icons";

interface BandeauProps {
  icone: ReactNode;
  titre: string;
  texte?: ReactNode;
  /** Titre de la page entière, et non d'un écran du tableau de bord. */
  page?: boolean;
  /** Pastille au-dessus du titre. */
  etiquette?: string;
  children?: ReactNode;
}

const PRIX = PLANS.find((p) => p.id === "professionnel")!.amount;

/** Tête mauve d'un écran ou d'une page : ce qu'il y a à savoir, avant le détail. */
export default function Bandeau({ icone, titre, texte, page, etiquette, children }: BandeauProps) {
  const Titre = page ? "h1" : "h2";
  return (
    <div className="dg-tete">
      <span className="pb-icone" aria-hidden="true">
        {icone}
      </span>
      {etiquette && <p className="pb-etiquette">{etiquette}</p>}
      <Titre className="pb-titre">{titre}</Titre>
      {texte && <p className="pb-texte">{texte}</p>}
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

export function Etapes({
  etapes,
  titre = "Comment ça se passe",
}: {
  etapes: { titre: string; texte: string }[];
  titre?: string;
}) {
  return (
    <div className="card">
      <h3 className="pb-sous-titre">{titre}</h3>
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
