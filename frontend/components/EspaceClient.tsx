"use client";

import { useState } from "react";

/**
 * Ouvre la page de Stripe : changer de carte, retrouver ses paiements, résilier.
 * Avec `payer`, celle de la facture refusée.
 */
export default function EspaceClient({
  children,
  className = "btn secondary",
  payer = false,
}: {
  children: React.ReactNode;
  className?: string;
  payer?: boolean;
}) {
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function ouvrir() {
    setOccupe(true);
    setErreur(null);
    const r = await fetch("/api/paiement/gerer", {
      method: "POST",
      body: JSON.stringify({ payer }),
    }).catch(() => null);
    const d = (await r?.json().catch(() => null)) as { url?: string; error?: string } | null;
    if (r?.ok && d?.url) return window.location.assign(d.url);
    setErreur(d?.error ?? "Pas de connexion. Réessayez.");
    setOccupe(false);
  }

  return (
    <>
      <button type="button" className={className} disabled={occupe} onClick={() => void ouvrir()}>
        {occupe ? "Un instant…" : children}
      </button>
      {erreur && (
        <p className="ob-erreur" role="alert">
          {erreur}
        </p>
      )}
    </>
  );
}
