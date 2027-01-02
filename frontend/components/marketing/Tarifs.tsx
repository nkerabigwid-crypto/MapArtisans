"use client";

import { insecables } from "@/lib/format";
import { useState } from "react";
import Link from "next/link";
import { ChoixPeriode, PrixFormule } from "@/components/PrixFormule";
import { BlurFade } from "@/components/ui/blur-fade";
import { PLANS, type Periode } from "@/lib/data";
import type { Langue } from "@/lib/langue";
import { texteFormule } from "@/lib/textes/formules";

const TEXTES = {
  fr: { conseille: "Recommandé", essayer: "Essayer 14 jours", choisir: "Choisir" },
  en: { conseille: "Recommended", essayer: "Try it for 14 days", choisir: "Choose" },
};

/** La grille des formules, au mois ou à l'année. */
export default function Tarifs({ langue }: { langue: Langue }) {
  const t = TEXTES[langue];
  const [periode, setPeriode] = useState<Periode>("mois");
  return (
    <>
      <ChoixPeriode periode={periode} onChange={setPeriode} langue={langue} />
      <div className="lp-plans">
          {PLANS.map((plan, i) => {
            const { name, audience, titre, restantes, aVenir } = texteFormule(plan.id, langue);
            return (
            <BlurFade key={plan.id} delay={0.12 + i * 0.08} inView className="lp-plan-fade">
              <div className={`lp-plan${plan.recommended ? " featured" : ""}`}>
                {plan.recommended && <div className="lp-plan-flag">{t.conseille}</div>}
                <div className="lp-plan-name">{name}</div>
                <p className="lp-plan-aud">{audience}</p>
                {/* Le prix vient APRÈS l'audience, comme sur /abonnement :
                    on sait d'abord à qui la formule s'adresse. */}
                <PrixFormule
                  plan={plan}
                  periode={periode}
                  className="lp-plan-price"
                  langue={langue}
                />
                <p className="plan-list-titre">{titre}</p>
                <ul className="lp-plan-list">
                  {restantes.map((f) => (
                    <li key={f}>{insecables(f)}</li>
                  ))}
                </ul>
                {aVenir.map((f) => (
                  <p key={f} className="plan-bientot">
                    {insecables(f)}
                  </p>
                ))}
                <Link
                  href={
                    plan.id === "basique"
                      ? "/onboarding"
                      : `/onboarding?formule=${plan.id}&periode=${periode}`
                  }
                  className={`lp-btn lp-plan-cta${plan.recommended ? "" : " ghost"}`}
                >
                  {/* Déo, 30.12.2026 : l'essai reste seulement pour Basique. */}
                  {plan.id === "basique" ? t.essayer : `${t.choisir} ${name}`}
                </Link>
              </div>
            </BlurFade>
            );
          })}
      </div>
    </>
  );
}
