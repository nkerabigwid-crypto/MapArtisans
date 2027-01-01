"use client";

import { insecables } from "@/lib/format";
import { useState } from "react";
import Link from "next/link";
import { ChoixPeriode, PrixFormule } from "@/components/PrixFormule";
import { BlurFade } from "@/components/ui/blur-fade";
import { PLANS, decouperFonctions, type Periode } from "@/lib/data";

/** La grille des formules, au mois ou à l'année. */
export default function Tarifs() {
  const [periode, setPeriode] = useState<Periode>("mois");
  return (
    <>
      <ChoixPeriode periode={periode} onChange={setPeriode} />
      <div className="lp-plans">
          {PLANS.map((plan, i) => {
            const { titre, restantes, aVenir } = decouperFonctions(plan.features);
            return (
            <BlurFade key={plan.id} delay={0.12 + i * 0.08} inView className="lp-plan-fade">
              <div className={`lp-plan${plan.recommended ? " featured" : ""}`}>
                {plan.recommended && <div className="lp-plan-flag">Recommandé</div>}
                <div className="lp-plan-name">{plan.name}</div>
                <p className="lp-plan-aud">{plan.audience}</p>
                {/* Le prix vient APRÈS l'audience, comme sur /abonnement :
                    on sait d'abord à qui la formule s'adresse. */}
                <PrixFormule plan={plan} periode={periode} className="lp-plan-price" />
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
                  {plan.id === "basique" ? "Essayer 14 jours" : `Choisir ${plan.name}`}
                </Link>
              </div>
            </BlurFade>
            );
          })}
      </div>
    </>
  );
}
