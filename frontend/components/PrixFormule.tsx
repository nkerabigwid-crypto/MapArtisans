import {
  REMISE_ANNUELLE,
  formatPrix,
  prixCentimes,
  prixParMoisCentimes,
  type Periode,
  type Plan,
} from "@/lib/data";

/**
 * Le prix d'une formule, et le choix entre mois et année.
 *
 * Partagés par la page d'accueil et /abonnement : deux affichages différents du
 * même prix feraient douter qu'il s'agisse de la même offre.
 */
export function PrixFormule({
  plan,
  periode,
  className,
}: {
  plan: Plan;
  periode: Periode;
  className: string;
}) {
  // À l'année, le grand chiffre est ce qui sera débité, pas sa part mensuelle.
  const prix = prixCentimes(plan, periode);
  return (
    <div className={className}>
      {formatPrix(prix)} <span className="plan-cur">CHF</span>
      {periode === "an" ? (
        <>
          <span className="plan-per">
            par an, soit {formatPrix(prixParMoisCentimes(plan, "an"))} CHF par mois
          </span>
          <span className="plan-per plan-economie">
            {formatPrix(plan.amount * 1200 - prix)} CHF d&apos;économie
          </span>
        </>
      ) : (
        <span className="plan-per">par mois, sans engagement</span>
      )}
    </div>
  );
}

export function ChoixPeriode({
  periode,
  onChange,
}: {
  periode: Periode;
  onChange: (p: Periode) => void;
}) {
  return (
    <div className="choix-periode" role="group" aria-label="Payer au mois ou à l'année">
      {(["mois", "an"] as const).map((p) => (
        <button key={p} type="button" aria-pressed={periode === p} onClick={() => onChange(p)}>
          {p === "mois" ? "Au mois" : `À l'année, -${REMISE_ANNUELLE} %`}
        </button>
      ))}
    </div>
  );
}
