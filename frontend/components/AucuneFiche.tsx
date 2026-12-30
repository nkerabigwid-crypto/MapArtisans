"use client";

import { useRouter } from "next/navigation";
import RechercheFiche from "./RechercheFiche";

/**
 * Écran d'accueil d'un compte sans fiche rattachée.
 *
 * Il demandait la connexion au compte Google, donc l'accord de Google à notre
 * demande d'accès : personne ne pouvait dépasser cet écran. Un nom et une ville
 * suffisent pour tout ce qui ne lit pas les avis et ne publie pas.
 */
export default function AucuneFiche({ companyName }: { companyName: string }) {
  const router = useRouter();
  return (
    <div className="vide">
      <h1 className="vide-titre">Bienvenue, {companyName}</h1>
      <p className="vide-texte">
        Une seule étape : retrouver votre fiche Google. Aucun mot de passe Google n&apos;est
        demandé.
      </p>
      <RechercheFiche nomInitial={companyName} onRattachee={() => router.refresh()} />
      <ol className="vide-liste vide-suite">
        <li>Votre première position arrive en quelques minutes.</li>
        <li>Vos clients servis reçoivent la demande d&apos;avis par SMS, automatiquement.</li>
        <li>Votre QR code d&apos;avis est prêt à imprimer.</li>
      </ol>
      <p className="vide-note">
        Vos 14 jours d&apos;essai commencent quand votre fiche est retrouvée. Pas encore de fiche
        Google ? Nous la créons dès le premier mois payé. Écrivez-nous à{" "}
        <a href="mailto:contact@mapartisans.com">contact@mapartisans.com</a>.
      </p>
    </div>
  );
}
