import EspaceClient from "@/components/EspaceClient";
import type { Company } from "@/lib/data";
import { formatDay } from "@/lib/data";

interface SubscriptionBannerProps {
  company: Company;
}

/**
 * Bandeau de paiement en échec.
 *
 * Affiché pendant les sept jours laissés pour régler. Ensuite `AccesFerme`
 * remplace tout l'écran : Déo, 30.12.2026, sans paiement nos services s'arrêtent.
 *
 * Le message annonce une date d'interruption concrète plutôt qu'un vague
 * « veuillez régulariser » : c'est ce qui rend l'urgence lisible.
 */
export default function SubscriptionBanner({ company }: SubscriptionBannerProps) {
  const { grace_period_ends_at } = company;

  return (
    <div className="sub-banner" role="status">
      <div className="sub-banner-text">
        <div className="sub-banner-title">Paiement refusé</div>
        <p className="sub-banner-body">
          {grace_period_ends_at ? (
            <>
              Sans paiement, tous nos services s&apos;arrêtent le{" "}
              <b>{formatDay(grace_period_ends_at)}</b>.
            </>
          ) : (
            <>Votre dernier prélèvement a échoué. Réglez-le par carte.</>
          )}
        </p>
      </div>
      <EspaceClient payer className="btn sub-banner-btn">
        Payer maintenant
      </EspaceClient>
    </div>
  );
}
