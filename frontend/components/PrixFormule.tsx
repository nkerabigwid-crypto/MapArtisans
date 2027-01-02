import {
  REMISE_ANNUELLE,
  formatPrix,
  prixCentimes,
  prixParMoisCentimes,
  type Periode,
  type Plan,
} from "@/lib/data";
import type { Langue } from "@/lib/langue";

const TEXTES = {
  fr: {
    parAn: (mois: string) => `par an, soit ${mois} CHF par mois`,
    economie: (chf: string) => `${chf} CHF d'économie`,
    parMois: "par mois, sans engagement",
    choix: "Payer au mois ou à l'année",
    mois: "Au mois",
    an: `À l'année, -${REMISE_ANNUELLE} %`,
  },
  en: {
    parAn: (mois: string) => `per year, that is ${mois} CHF per month`,
    economie: (chf: string) => `You save ${chf} CHF`,
    parMois: "per month, no commitment",
    choix: "Pay monthly or yearly",
    mois: "Monthly",
    an: `Yearly, -${REMISE_ANNUELLE}%`,
  },
};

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
  langue = "fr",
}: {
  plan: Plan;
  periode: Periode;
  className: string;
  langue?: Langue;
}) {
  const t = TEXTES[langue];
  // À l'année, le grand chiffre est ce qui sera débité, pas sa part mensuelle.
  const prix = prixCentimes(plan, periode);
  return (
    <div className={className}>
      {formatPrix(prix)} <span className="plan-cur">CHF</span>
      {periode === "an" ? (
        <>
          <span className="plan-per">
            {t.parAn(formatPrix(prixParMoisCentimes(plan, "an")))}
          </span>
          <span className="plan-per plan-economie">
            {t.economie(formatPrix(plan.amount * 1200 - prix))}
          </span>
        </>
      ) : (
        <span className="plan-per">{t.parMois}</span>
      )}
    </div>
  );
}

export function ChoixPeriode({
  periode,
  onChange,
  langue = "fr",
}: {
  periode: Periode;
  onChange: (p: Periode) => void;
  langue?: Langue;
}) {
  const t = TEXTES[langue];
  return (
    <div className="choix-periode" role="group" aria-label={t.choix}>
      {(["mois", "an"] as const).map((p) => (
        <button key={p} type="button" aria-pressed={periode === p} onClick={() => onChange(p)}>
          {t[p]}
        </button>
      ))}
    </div>
  );
}
