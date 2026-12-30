"use client";

import { useRouter } from "next/navigation";
import EtatPreparation, { type Preparation } from "./EtatPreparation";
import RechercheFiche from "./RechercheFiche";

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
    <div className="vide">
      <h1 className="vide-titre">Bienvenue, {companyName}</h1>
      {/* Il a payé et n'a pas de fiche : c'est la première chose à lui montrer. */}
      {preparation && (
        <div className="card fiche-etat">
          <EtatPreparation preparation={preparation} />
        </div>
      )}
      <p className="vide-texte">
        {preparation && preparation.etape !== "prete"
          ? "Vous avez déjà une fiche Google ? Retrouvez-la ici."
          : "Une seule étape : retrouver votre fiche Google."}{" "}
        Aucun mot de passe Google n&apos;est demandé.
      </p>
      <RechercheFiche nomInitial={companyName} onRattachee={() => router.refresh()} />
      <ol className="vide-liste vide-suite">
        <li>Votre première position arrive en quelques minutes.</li>
        <li>Vos clients servis reçoivent la demande d&apos;avis par SMS, automatiquement.</li>
        <li>Votre QR code d&apos;avis est prêt à imprimer.</li>
      </ol>
      <p className="vide-note">
        {enEssai && "Vos 14 jours d'essai commencent quand votre fiche est retrouvée. "}
        Pas encore de fiche Google ? Nous la créons dès le premier mois payé : un e-mail vous guide. Une question :{" "}
        <a href="mailto:contact@mapartisans.com">contact@mapartisans.com</a>.
      </p>
    </div>
  );
}
