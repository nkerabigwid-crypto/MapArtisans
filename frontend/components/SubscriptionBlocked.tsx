"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import Bandeau from "./Bandeau";
import { CardIcon } from "./icons";
import type { Company } from "@/lib/data";
import { formatDay, formatPlanLabel } from "@/lib/data";

interface SubscriptionBlockedProps {
  company: Company;
  onReactivate: () => void;
}

/**
 * Écran de blocage — abonnement résilié.
 *
 * Contrairement à `past_due`, le blocage est ici justifié : le service a cessé,
 * afficher un dashboard vivant serait mensonger. L'écran dit donc précisément
 * ce qui s'est arrêté, et rassure sur ce qui n'a pas été perdu — la fiche Google
 * appartient à l'artisan, MapArtisans ne fait que la gérer.
 *
 * La réactivation passe par un AlertDialog et non un Dialog : l'action engage
 * un prélèvement, elle doit exiger une réponse explicite plutôt que de se
 * refermer sur un clic à côté.
 */
export default function SubscriptionBlocked({ company, onReactivate }: SubscriptionBlockedProps) {
  const stopped = [
    "Les demandes d'avis à vos clients",
    "Vos publications de la semaine",
    "Le suivi de votre position sur Maps",
  ];

  return (
    <section className="view blocked" aria-label="Abonnement résilié">
      <Bandeau
        icone={<CardIcon />}
        etiquette="Abonnement résilié"
        titre={
          company.canceled_at
            ? `En pause depuis le ${formatDay(company.canceled_at)}`
            : "Votre abonnement a pris fin"
        }
        texte="Votre fiche Google et vos avis restent à vous. Rien n'a été supprimé."
      >
        <AlertDialog.Root>
          <AlertDialog.Trigger className="btn pb-bouton">
            Réactiver l&apos;abonnement
          </AlertDialog.Trigger>
          <AlertDialog.Portal>
            <AlertDialog.Backdrop className="sheet-backdrop" />
            <AlertDialog.Popup className="confirm-popup">
              <AlertDialog.Title className="confirm-title">
                Réactiver pour {formatPlanLabel(company)}&nbsp;?
              </AlertDialog.Title>
              <AlertDialog.Description className="confirm-body">
                Le prélèvement reprend aujourd&apos;hui. Les demandes d&apos;avis et les relevés
                de position repartent aussitôt.
              </AlertDialog.Description>
              <div className="confirm-actions">
                <AlertDialog.Close className="btn secondary">Annuler</AlertDialog.Close>
                <AlertDialog.Close className="btn" onClick={onReactivate}>
                  Réactiver
                </AlertDialog.Close>
              </div>
            </AlertDialog.Popup>
          </AlertDialog.Portal>
        </AlertDialog.Root>
      </Bandeau>
      <div className="card">
        <h3 className="pb-sous-titre">Ce qui s&apos;est arrêté</h3>
        <ul className="blocked-list">
          {stopped.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
