"use client";

import { useState } from "react";

/** Ajout d'un rendez-vous pris au téléphone ou sur place. */
export default function AjoutRendezVous({
  profileId,
  onAjoute,
}: {
  profileId: string;
  onAjoute: () => void;
}) {
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function envoyer(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formulaire = e.currentTarget;
    const d = new FormData(formulaire);
    setErreur(null);
    setOccupe(true);
    try {
      const r = await fetch("/api/rendez-vous", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ficheId: profileId,
          nom: d.get("nom"),
          telephone: d.get("telephone"),
          details: d.get("details"),
          // Converti ICI : le serveur est en heure universelle, et « 14:00 »
          // sans fuseau y deviendrait 15 h ou 16 h en Suisse.
          quand: new Date(String(d.get("quand"))).toISOString(),
        }),
      });
      if (r.ok) {
        formulaire.reset();
        formulaire.closest("details")?.removeAttribute("open");
        onAjoute();
        return;
      }
      const j = await r.json().catch(() => ({}));
      setErreur(j.error ?? "Le rendez-vous n'a pas été enregistré.");
    } catch {
      setErreur("Connexion impossible. Vérifiez votre réseau.");
    } finally {
      setOccupe(false);
    }
  }

  return (
    <details className="card agenda-ajout">
      <summary>Ajouter un rendez-vous</summary>
      <form className="da-form" onSubmit={envoyer}>
        <label className="field-label" htmlFor="rdv-nom">
          Client
        </label>
        <input id="rdv-nom" name="nom" className="field-control" required maxLength={120} />
        <label className="field-label" htmlFor="rdv-tel">
          Mobile
        </label>
        <input
          id="rdv-tel"
          name="telephone"
          type="tel"
          className="field-control"
          required
          placeholder="079 123 45 67"
        />
        <label className="field-label" htmlFor="rdv-quand">
          Jour et heure
        </label>
        <input
          id="rdv-quand"
          name="quand"
          type="datetime-local"
          className="field-control"
          required
        />
        <label className="field-label" htmlFor="rdv-details">
          Note (facultatif)
        </label>
        <input id="rdv-details" name="details" className="field-control" maxLength={500} />
        {erreur && (
          <p className="ob-erreur" role="alert">
            {erreur}
          </p>
        )}
        <button type="submit" className="btn" disabled={occupe}>
          {occupe ? "Enregistrement…" : "Enregistrer"}
        </button>
      </form>
    </details>
  );
}
