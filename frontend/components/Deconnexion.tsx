"use client";

import { useState } from "react";

/** Il reprend son accès Google. En deux temps : ses avis lus disparaissent d'ici. */
export default function Deconnexion({
  profileId,
  onFait,
}: {
  profileId: string;
  onFait: () => void;
}) {
  const [demande, setDemande] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState(false);

  async function deconnecter() {
    setOccupe(true);
    const r = await fetch(`/api/fiche/google?ficheId=${profileId}`, { method: "DELETE" }).catch(
      () => null,
    );
    setOccupe(false);
    setErreur(!r?.ok);
    if (r?.ok) onFait();
  }

  return (
    <div className="settings-row">
      <div>
        <div className="row-title">Déconnecter mon compte Google</div>
        <p className="as-aide">
          {demande
            ? "Nous rendons l'accès à Google et effaçons d'ici les avis lus. Sur Google, rien ne change."
            : "Vous reprenez l'accès quand vous voulez."}
        </p>
        {erreur && (
          <p className="ob-erreur" role="alert">
            La déconnexion n&apos;a pas abouti. Réessayez.
          </p>
        )}
      </div>
      <button
        type="button"
        className="btn secondary"
        disabled={occupe}
        onClick={() => (demande ? void deconnecter() : setDemande(true))}
      >
        {demande ? "Confirmer" : "Déconnecter"}
      </button>
    </div>
  );
}
