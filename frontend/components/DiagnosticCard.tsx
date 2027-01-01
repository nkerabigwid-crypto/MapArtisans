"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ActionDiagnostic, Defaut } from "@/lib/diagnostic";
import type { EtatDiagnostic } from "@/lib/useDiagnostic";

const GERER_FICHE = "https://business.google.com/";

/** Le rapport : chaque défaut, sa solution, comment faire, et en combien de temps. */
export default function DiagnosticCard({
  profileId,
  etat,
  onDemanderAvis,
}: {
  profileId: string;
  etat: EtatDiagnostic;
  onDemanderAvis: () => void;
}) {
  const { diagnostic: d, erreur, refaire } = etat;

  return (
    <>
      <div className="section-label">Diagnostic de votre fiche Google</div>

      {!d && (
        <div className="card" role="status">
          {erreur ? (
            <>
              <p className="dg-texte">{erreur}</p>
              <button type="button" className="btn secondary" onClick={refaire}>
                Réessayer
              </button>
            </>
          ) : (
            <p className="dg-texte">Nous examinons votre fiche et vos concurrents…</p>
          )}
        </div>
      )}

      {d && (
        <>
          <div className="card dg-entete">
            <div>
              <div className="dg-nom">{d.nom}</div>
              <div className="dg-date">
                Examinée le{" "}
                {new Date(d.le).toLocaleDateString("fr-CH", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                  timeZone: "Europe/Zurich",
                })}
              </div>
            </div>
            <span className={`dg-bilan ${d.defauts.length ? "warn" : "good"}`}>
              {d.defauts.length === 0
                ? "Rien à corriger"
                : `${d.defauts.length} défaut${d.defauts.length > 1 ? "s" : ""} à corriger`}
            </span>
          </div>

          {d.defauts.map((x, i) => (
            <CarteDefaut
              key={x.id}
              numero={i + 1}
              defaut={x}
              profileId={profileId}
              onDemanderAvis={onDemanderAvis}
            />
          ))}

          {d.bien.length > 0 && (
            <>
              <div className="section-label">Ce qui va bien</div>
              <ul className="card dg-bien">
                {d.bien.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </>
          )}

          <p className="dg-source">
            Données <SourceGoogle />. Pas encore vérifiés : le texte de votre fiche, vos services et vos
            réponses aux avis. Google ne nous y donne pas encore accès.
          </p>
        </>
      )}
    </>
  );
}

/** Mention exigée par Google : ni traduite, ni coupée en deux lignes. */
function SourceGoogle() {
  return (
    <span translate="no" className="dg-google">
      Google Maps
    </span>
  );
}

function CarteDefaut({
  numero,
  defaut: x,
  profileId,
  onDemanderAvis,
}: {
  numero: number;
  defaut: Defaut;
  profileId: string;
  onDemanderAvis: () => void;
}) {
  const max = Math.max(1, ...(x.comparaison?.map((c) => c.avis) ?? []));

  return (
    <article className="card dg-defaut">
      <h3 className="dg-titre">
        <span className="dg-numero" aria-hidden="true">
          {numero}
        </span>
        {x.titre}
      </h3>
      <p className="dg-texte">{x.constat}</p>

      {x.comparaison && (
        <>
          <ul className="dg-barres" aria-label="Nombre d'avis">
            {x.comparaison.map((c, i) => (
              <li key={i} className={c.vous ? "vous" : undefined}>
                <span className="dg-barre-nom">{c.nom}</span>
                <span className="dg-barre" aria-hidden="true">
                  <i style={{ width: `${Math.max(2, (c.avis / max) * 100)}%` }} />
                </span>
                <span className="dg-barre-n">{c.avis}</span>
              </li>
            ))}
          </ul>
          <p className="dg-source">
            Données <SourceGoogle />
          </p>
        </>
      )}

      <h4 className="dg-rubrique">La solution</h4>
      <p className="dg-texte fort">{x.solution}</p>

      <h4 className="dg-rubrique">Comment faire</h4>
      <ol className="dg-etapes">
        {x.etapes.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ol>

      <h4 className="dg-rubrique">En combien de temps</h4>
      <p className="dg-texte">{x.delai}</p>

      {x.action && (
        <Action action={x.action} profileId={profileId} onDemanderAvis={onDemanderAvis} />
      )}
    </article>
  );
}

function Action({
  action,
  profileId,
  onDemanderAvis,
}: {
  action: ActionDiagnostic;
  profileId: string;
  onDemanderAvis: () => void;
}) {
  const router = useRouter();
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  if (action.type === "fiche") {
    return (
      <a className="btn" href={GERER_FICHE} target="_blank" rel="noopener noreferrer">
        {action.libelle}
      </a>
    );
  }
  if (action.type === "avis") {
    return (
      <button type="button" className="btn" onClick={onDemanderAvis}>
        {action.libelle}
      </button>
    );
  }

  const { motCle, remplace } = action;
  async function suivre() {
    setErreur(null);
    setOccupe(true);
    try {
      const r = await fetch("/api/mots-cles", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ profileId, motCle, remplace }),
      });
      // Occupé jusqu'au rapport refait : il fera disparaître ce bouton.
      if (r.ok) return router.refresh();
      const d = await r.json().catch(() => ({}));
      setErreur(d.error ?? "Le changement n'a pas abouti.");
    } catch {
      setErreur("Connexion impossible. Vérifiez votre réseau.");
    }
    setOccupe(false);
  }

  return (
    <>
      <button type="button" className="btn" disabled={occupe} onClick={suivre}>
        {occupe ? "Enregistrement…" : action.libelle}
      </button>
      {erreur && (
        <p className="ob-erreur" role="alert">
          {erreur}
        </p>
      )}
    </>
  );
}
