"use client";

import { useState } from "react";
import type { EtapeAvis } from "@/lib/server/reviewPolicy";

const FINI: Partial<Record<EtapeAvis, string>> = {
  a_publier: "Merci. Nous publions votre réponse sur Google.",
  en_ligne: "Votre réponse est en ligne sur Google.",
  sans_reponse: "C'est noté : nous ne répondons pas à cet avis.",
};

/** Le client relit, change s'il veut, et dit OK. Un seul écran, sans connexion. */
export default function AccordAvis({
  jeton,
  reponse,
  etape: depart,
}: {
  jeton: string;
  reponse: string;
  etape: EtapeAvis;
}) {
  const [texte, setTexte] = useState(reponse);
  const [etape, setEtape] = useState(depart);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function decider(accord: boolean) {
    setOccupe(true);
    setErreur(null);
    const r = await fetch("/api/avis/accord", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jeton, accord, texte }),
    }).catch(() => null);
    setOccupe(false);
    if (r?.ok) setEtape(accord ? "a_publier" : "sans_reponse");
    else {
      const d = (await r?.json().catch(() => null)) as { error?: string } | null;
      setErreur(d?.error ?? "Pas de connexion. Réessayez.");
    }
  }

  const modifiable = etape === "a_valider" || etape === "sans_reponse";
  return (
    <div className="card accord">
      <label className="field-label" htmlFor="accord-texte">
        {modifiable ? "Notre réponse, à changer si vous voulez" : "La réponse"}
      </label>
      <textarea
        id="accord-texte"
        className="field-control as-reponse"
        rows={7}
        maxLength={4000}
        value={texte}
        readOnly={!modifiable}
        onChange={(e) => setTexte(e.target.value)}
      />
      {FINI[etape] && (
        <p className="da-succes" role="status">
          {FINI[etape]}
        </p>
      )}
      {erreur && (
        <p className="ob-erreur" role="alert">
          {erreur}
        </p>
      )}
      {modifiable && (
        <div className="as-boutons">
          <button className="btn" disabled={occupe} onClick={() => void decider(true)}>
            OK, publiez-la
          </button>
          {etape === "a_valider" && (
            <button className="btn secondary" disabled={occupe} onClick={() => void decider(false)}>
              Ne pas répondre
            </button>
          )}
        </div>
      )}
      {etape === "a_valider" && (
        <p className="as-aide">Rien ne part sur Google sans votre OK.</p>
      )}
    </div>
  );
}
