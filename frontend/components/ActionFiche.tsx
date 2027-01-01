"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ActionDiagnostic } from "@/lib/diagnostic";

const GERER_FICHE = "https://business.google.com/";

/** Le bouton d'un problème ou d'une tâche : la fiche, un avis, une recherche, l'IA. */
export default function ActionFiche({
  action,
  profileId,
  onDemanderAvis,
  onRefaire,
  classe = "btn",
}: {
  action: ActionDiagnostic;
  classe?: string;
  profileId: string;
  onDemanderAvis: () => void;
  /** Refaire le rapport, après une mesure. */
  onRefaire: () => void;
}) {
  const router = useRouter();
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  if (action.type === "fiche") {
    return (
      <a className={classe} href={GERER_FICHE} target="_blank" rel="noopener noreferrer">
        {action.libelle}
      </a>
    );
  }
  if (action.type === "avis") {
    return (
      <button type="button" className={classe} onClick={onDemanderAvis}>
        {action.libelle}
      </button>
    );
  }

  const ia = action.type === "ia";
  async function envoyer() {
    setErreur(null);
    setOccupe(true);
    try {
      const r = await fetch(ia ? "/api/fiche/visibilite-ia" : "/api/mots-cles", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          action.type === "suivre"
            ? { profileId, motCle: action.motCle, remplace: action.remplace }
            : { profileId },
        ),
      });
      // Occupé jusqu'au rapport refait : il fera disparaître ce bouton.
      if (r.ok) return ia ? onRefaire() : router.refresh();
      const d = await r.json().catch(() => ({}));
      setErreur(d.error ?? "La demande n'a pas abouti.");
    } catch {
      setErreur("Connexion impossible. Vérifiez votre réseau.");
    }
    setOccupe(false);
  }

  const attente = ia ? "L'IA cherche, jusqu'à une minute…" : "Enregistrement…";
  return (
    <>
      <button type="button" className={classe} disabled={occupe} onClick={envoyer}>
        {occupe ? attente : action.libelle}
      </button>
      {erreur && (
        <p className="ob-erreur" role="alert">
          {erreur}
        </p>
      )}
    </>
  );
}
