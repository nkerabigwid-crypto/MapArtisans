"use client";

import { useRouter } from "next/navigation";
import Bandeau, { Etapes } from "./Bandeau";
import EtatPreparation, { type Preparation } from "./EtatPreparation";
import { SearchIcon } from "./icons";
import RechercheFiche from "./RechercheFiche";

const ETAPES = [
  { titre: "Votre position", texte: "Le premier relevé arrive en quelques minutes." },
  {
    titre: "Vos avis",
    texte: "Vos clients servis reçoivent la demande par SMS, automatiquement.",
  },
  { titre: "Votre QR code", texte: "Il est prêt à imprimer, pour le comptoir ou la facture." },
];

/**
 * Écran d'accueil d'un compte sans fiche rattachée.
 *
 * Il demandait la connexion au compte Google, donc l'accord de Google à notre
 * demande d'accès : personne ne pouvait dépasser cet écran. Un nom et une ville
 * suffisent pour tout ce qui ne lit pas les avis et ne publie pas.
 */
export default function AucuneFiche({
  companyName,
  preparation,
  enEssai,
}: {
  companyName: string;
  preparation: Preparation;
  /** Un abonné n'a pas d'essai à attendre : il paie déjà, ou sa date est fixée. */
  enEssai: boolean;
}) {
  const router = useRouter();
  return (
    <section className="view" aria-label="Accueil">
      <Bandeau
        icone={<SearchIcon />}
        titre={`Bienvenue, ${companyName}`}
        texte={`${
          preparation && preparation.etape !== "prete"
            ? "Vous avez déjà une fiche Google\u00a0? Retrouvez-la ici."
            : "Une seule étape\u00a0: retrouver votre fiche Google."
        } Aucun mot de passe Google n'est demandé.`}
      />
      {/* Il a payé et n'a pas de fiche : c'est la première chose à lui montrer. */}
      {preparation && (
        <div className="card">
          <EtatPreparation preparation={preparation} />
        </div>
      )}
      <RechercheFiche nomInitial={companyName} onRattachee={() => router.refresh()} />
      <Etapes etapes={ETAPES} titre="Ce qui se passe ensuite" />
      <p className="vue-vide">
        {enEssai && "Vos 14 jours d'essai commencent quand votre fiche est retrouvée. "}
        Pas encore de fiche Google&nbsp;? Nous la créons dès le premier mois payé&nbsp;: un e-mail
        vous guide. Une question&nbsp;?{" "}
        <a href="mailto:contact@mapartisans.com">contact@mapartisans.com</a>
      </p>
    </section>
  );
}
