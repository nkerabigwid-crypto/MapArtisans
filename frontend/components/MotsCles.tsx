"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/** Mots-clés suivis : en ajouter jusqu'au plafond de la formule, en retirer. */
export default function MotsCles({
  profileId,
  motsCles,
  max,
}: {
  profileId: string;
  motsCles: string[];
  max: number;
}) {
  const router = useRouter();
  const [saisie, setSaisie] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function envoyer(methode: "POST" | "DELETE", motCle: string) {
    setErreur(null);
    setOccupe(true);
    try {
      const r = await fetch("/api/mots-cles", {
        method: methode,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ profileId, motCle }),
      });
      if (r.ok) {
        if (methode === "POST") setSaisie("");
        router.refresh();
        return;
      }
      const d = await r.json().catch(() => ({}));
      setErreur(d.error ?? "Le changement n'a pas abouti.");
    } catch {
      setErreur("Connexion impossible. Vérifiez votre réseau.");
    } finally {
      setOccupe(false);
    }
  }

  return (
    <>
      <div className="section-label">
        Mots-clés suivis ({motsCles.length} sur {max})
      </div>
      <div className="card">
        {motsCles.map((m) => (
          <div key={m} className="settings-row">
            <div className="row-title">{m}</div>
            <button
              type="button"
              className="link-btn hit-44"
              disabled={occupe}
              aria-label={`Ne plus suivre ${m}`}
              onClick={() => {
                if (window.confirm(`Ne plus suivre « ${m} » ?`)) void envoyer("DELETE", m);
              }}
            >
              Retirer
            </button>
          </div>
        ))}

        {motsCles.length < max ? (
          <form
            className="motcle-form"
            onSubmit={(e) => {
              e.preventDefault();
              void envoyer("POST", saisie);
            }}
          >
            <label className="field-label" htmlFor="motcle-ajout">
              Ajouter un mot-clé
            </label>
            <div className="motcle-ligne">
              <input
                id="motcle-ajout"
                className="field-control"
                required
                minLength={3}
                maxLength={80}
                value={saisie}
                onChange={(e) => setSaisie(e.target.value)}
                placeholder="dépannage chauffage sierre"
              />
              <button type="submit" className="btn" disabled={occupe}>
                Suivre
              </button>
            </div>
          </form>
        ) : (
          max === 1 && (
            <div className="motcle-plus">
              <p>La formule Essentiel en suit cinq.</p>
              <a className="btn" href="/abonnement">
                Voir les formules
              </a>
            </div>
          )
        )}
        {erreur && (
          <p className="ob-erreur" role="alert">
            {erreur}
          </p>
        )}
      </div>
    </>
  );
}
