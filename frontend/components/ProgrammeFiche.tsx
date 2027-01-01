"use client";

import ActionFiche from "./ActionFiche";
import { jourFr, type EtapeProgramme, type Tache } from "@/lib/programme";

/** Le programme de corrections : quatre étapes, qui s'en charge, et où il en est. */
export default function ProgrammeFiche({
  programme,
  faites,
  erreur,
  profileId,
  onCocher,
  onDemanderAvis,
  onRefaire,
}: {
  programme: EtapeProgramme[];
  faites: Record<string, string | null>;
  erreur: string | null;
  profileId: string;
  onCocher: (tache: string, faite: boolean) => void;
  onDemanderAvis: () => void;
  onRefaire: () => void;
}) {
  return (
    <>
      {erreur && (
        <p className="ob-erreur" role="alert">
          {erreur}
        </p>
      )}
      <ol className="pg">
        {programme.map((e, i) => {
          const enOrdre = e.taches.filter((t) => t.etat === "fait");
          const visibles = e.taches.filter((t) => t.etat !== "fait");
          const finissables = e.taches.filter((t) => t.etat !== "continu");
          const faits = finissables.filter((t) => t.etat === "fait" || faites[t.id]).length;
          const fini = finissables.length > 0 && faits === finissables.length;
          return (
            <li key={e.titre} className="card pg-etape">
              <div className="pg-tete">
                <span className={`pg-numero${fini ? " fini" : ""}`} aria-hidden="true">
                  {fini ? "✓" : i + 1}
                </span>
                <div>
                  <p className="dg-mot">{e.mots}</p>
                  <h3 className="pg-titre">{e.titre}</h3>
                  <p className="pg-quand">{e.quand}</p>
                </div>
                {finissables.length > 0 && (
                  <span className="pg-compte">
                    {faits} sur {finissables.length}
                  </span>
                )}
              </div>
              <p className="dg-texte">{e.but}</p>
              <ul className="pg-taches">
                {visibles.map((t) => (
                  <Ligne
                    key={t.id}
                    tache={t}
                    faiteLe={faites[t.id] ?? null}
                    profileId={profileId}
                    onCocher={onCocher}
                    onDemanderAvis={onDemanderAvis}
                    onRefaire={onRefaire}
                  />
                ))}
              </ul>
              {enOrdre.length > 0 && (
                <p className="pg-ordre">
                  <b>Déjà en ordre :</b> {enOrdre.map((t) => t.titre).join(", ")}.
                </p>
              )}
            </li>
          );
        })}
      </ol>
      <p className="dg-source">
        Les durées sont des estimations. Une correction visible sur Google se valide toute seule au
        prochain scan.
      </p>
    </>
  );
}

function Ligne({
  tache: t,
  faiteLe,
  profileId,
  onCocher,
  onDemanderAvis,
  onRefaire,
}: {
  tache: Tache;
  faiteLe: string | null;
  profileId: string;
  onCocher: (tache: string, faite: boolean) => void;
  onDemanderAvis: () => void;
  onRefaire: () => void;
}) {
  const faite = faiteLe !== null;
  const note = faite ? `Fait le ${jourFr(new Date(faiteLe))}` : t.preuve;
  return (
    <li className={`pg-tache${faite ? " faite" : ""}`}>
      {t.cochable ? (
        <input
          type="checkbox"
          className="pg-case"
          checked={faite}
          aria-label={`${t.titre} : c'est fait`}
          onChange={(e) => onCocher(t.id, e.target.checked)}
        />
      ) : (
        <span className={`pg-point ${t.etat}`} aria-hidden="true" />
      )}
      <div className="pg-corps">
        <p className="pg-nom">{t.titre}</p>
        <p className="pg-meta">
          <span className={`pg-qui ${t.qui}`}>{t.qui === "nous" ? "Nous" : "Vous"}</span>
          {t.minutes && !faite && <span>environ {t.minutes} min</span>}
          {note && <span>{note}</span>}
        </p>
        {t.etapes.length > 0 && !faite && (
          <details className="pg-comment">
            <summary>{t.qui === "nous" ? "Comment ça se passe" : "Comment faire"}</summary>
            <ol className="dg-etapes">
              {t.etapes.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ol>
            {t.action && (
              <ActionFiche
                action={t.action}
                classe="btn secondary"
                profileId={profileId}
                onDemanderAvis={onDemanderAvis}
                onRefaire={onRefaire}
              />
            )}
          </details>
        )}
      </div>
    </li>
  );
}
