"use client";

import { useState } from "react";
import { CHAMPS_FICHE, type InfosFiche } from "@/lib/ficheInfos";

/** Les questions au client, une seule page, sans connexion. Il peut revenir corriger. */
export default function QuestionsFiche({
  jeton,
  depart,
  envoye: dejaEnvoye,
  emailGestion,
}: {
  jeton: string;
  depart: Partial<InfosFiche>;
  envoye: boolean;
  /** Adresse Google à ajouter. `null` : nous la lui donnons par e-mail. */
  emailGestion: string | null;
}) {
  const [dejaFiche, setDejaFiche] = useState(depart.dejaFiche ?? null);
  const [envoye, setEnvoye] = useState(dejaEnvoye);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function envoyer(formulaire: HTMLFormElement) {
    setOccupe(true);
    setErreur(null);
    const r = await fetch("/api/fiche/infos", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...Object.fromEntries(new FormData(formulaire)), dejaFiche, jeton }),
    }).catch(() => null);
    setOccupe(false);
    if (r?.ok) {
      setEnvoye(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const d = (await r?.json().catch(() => null)) as { error?: string } | null;
    setErreur(d?.error ?? "Pas de connexion. Réessayez.");
  }

  return (
    <>
      {envoye && (
        <div className="card fiche-suite" role="status">
          <h2 className="pb-sous-titre">Bien reçu, nous préparons votre fiche</h2>
          {dejaFiche ? (
            <ol className="avis-etapes">
              <li>Cherchez le nom de votre entreprise sur Google, avec votre compte Google.</li>
              <li>
                Ouvrez les trois points, puis « Paramètres de la fiche » et « Utilisateurs et accès ».
              </li>
              <li>
                {emailGestion ? (
                  <>
                    Ajoutez <strong>{emailGestion}</strong> avec le rôle « Gestionnaire ».
                  </>
                ) : (
                  "Ajoutez l'adresse que nous vous envoyons par e-mail, avec le rôle « Gestionnaire »."
                )}
              </li>
            </ol>
          ) : (
            <p>
              Google contrôle chaque nouvelle fiche et peut vous demander une courte vidéo de votre
              activité. Nous vous guiderons.
            </p>
          )}
          <p>Envoyez vos photos en répondant à notre e-mail. Nous vous écrivons dès que la fiche est en ligne.</p>
        </div>
      )}

      <form
        className="card da-form fiche-form"
        onSubmit={(e) => {
          e.preventDefault();
          void envoyer(e.currentTarget);
        }}
      >
        <fieldset className="fiche-choix">
          <legend className="field-label">Avez-vous déjà une fiche Google&nbsp;?</legend>
          {[
            { v: true, t: "Oui, à mettre à jour" },
            { v: false, t: "Non, à créer" },
          ].map((o) => (
            <label key={o.t}>
              <input
                type="radio"
                name="situation"
                required
                checked={dejaFiche === o.v}
                onChange={() => setDejaFiche(o.v)}
              />
              {o.t}
            </label>
          ))}
        </fieldset>

        {CHAMPS_FICHE.map((c) => {
          const commun = {
            id: `f-${c.cle}`,
            name: c.cle,
            className: "field-control",
            maxLength: c.max,
            required: c.requis,
            defaultValue: depart[c.cle] ?? "",
            "aria-describedby": c.aide ? `f-${c.cle}-aide` : undefined,
          };
          return (
            <div key={c.cle}>
              <label className="field-label" htmlFor={commun.id}>
                {c.label}
                {!c.requis && " (facultatif)"}
              </label>
              {c.long ? <textarea {...commun} rows={4} /> : <input {...commun} />}
              {c.aide && (
                <p className="as-aide" id={`f-${c.cle}-aide`}>
                  {c.aide}
                </p>
              )}
            </div>
          );
        })}

        {erreur && (
          <p className="ob-erreur" role="alert">
            {erreur}
          </p>
        )}
        <button className="btn" disabled={occupe}>
          {occupe ? "Un instant…" : envoye ? "Envoyer la correction" : "Envoyer"}
        </button>
        <p className="as-aide">Aucun mot de passe ne vous sera demandé.</p>
      </form>
    </>
  );
}
