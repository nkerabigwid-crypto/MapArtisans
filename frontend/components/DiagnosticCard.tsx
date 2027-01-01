"use client";

import { useRef, useState } from "react";
import ActionFiche from "./ActionFiche";
import ProgrammeFiche from "./ProgrammeFiche";
import PourquoiAbonner from "./PourquoiAbonner";
import { EN_CLAIR, THEMES, themeDuDefaut, type Controle, type Defaut, type Theme } from "@/lib/diagnostic";
import { avecAbonnement } from "@/lib/offre";
import { DEMANDER_IA, jourFr } from "@/lib/programme";
import type { EtatDiagnostic } from "@/lib/useDiagnostic";

type Vue = "problemes" | "programme" | "controles";

const ancre = (t: Theme) => `mot-${THEMES.indexOf(t)}`;

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

/** Le scan de la fiche : les problèmes, le programme, et tout ce qui est contrôlé. */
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
  const [vue, setVue] = useState<Vue>("problemes");
  const vuesRef = useRef<HTMLDivElement>(null);
  // Ce qui vient d'être coché, par-dessus ce que le serveur a rendu : refaire
  // tout le scan pour une case coûterait des appels à Google.
  const [coches, setCoches] = useState<Record<string, string | null>>({});
  const [erreurCoche, setErreurCoche] = useState<string | null>(null);

  function voirTheme(t: Theme) {
    setVue("controles");
    requestAnimationFrame(() => document.getElementById(ancre(t))?.scrollIntoView({ block: "start" }));
  }

  // Le bouton est en bas de la liste : sans cela, le programme s'ouvrirait au milieu.
  function voirProgramme() {
    setVue("programme");
    requestAnimationFrame(() => vuesRef.current?.scrollIntoView({ block: "start" }));
  }

  async function cocher(tache: string, faite: boolean) {
    const avant = coches[tache];
    setErreurCoche(null);
    setCoches((c) => ({ ...c, [tache]: faite ? new Date().toISOString() : null }));
    const r = await fetch("/api/fiche/programme", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ profileId, tache, faite }),
    }).catch(() => null);
    if (r?.ok) return;
    setCoches((c) => {
      const suite = { ...c };
      if (avant === undefined) delete suite[tache];
      else suite[tache] = avant;
      return suite;
    });
    setErreurCoche("La case n'a pas été enregistrée. Vérifiez votre réseau, puis réessayez.");
  }

  if (!d) {
    return (
      <>
        <div className="section-label">Votre référencement local</div>
        <div className="card" role="status">
          {erreur ? (
            <>
              <p className="dg-texte">{erreur}</p>
              <button type="button" className="btn secondary" onClick={refaire}>
                Réessayer
              </button>
            </>
          ) : (
            <p className="dg-texte">
              Nous contrôlons votre référencement local, votre SEO local, votre fiche Google Maps et
              votre Visibilité IA…
            </p>
          )}
        </div>
      </>
    );
  }

  const faites: Record<string, string | null> = { ...d.faites, ...coches };
  const controles = d.controles.map((c) =>
    c.etat === "a_verifier" && faites[c.id] ? { ...c, etat: "bon" as const, constat: "Vérifié par vous" } : c,
  );
  const bons = controles.filter((c) => c.etat === "bon").length;
  const aVerifier = controles.filter((c) => c.etat === "a_verifier").length;
  const total = controles.length;
  const iaPossible = d.programme.some((e) => e.taches.some((t) => t.action?.type === "ia"));

  const vues: [Vue, string, number | null][] = [
    ["problemes", "Problèmes", d.defauts.length],
    ["programme", "Programme", null],
    ["controles", "Tout le scan", total],
  ];

  return (
    <>
      <div className="section-label">Votre référencement local</div>
      <div className="dg-tete">
        <div className="dg-tete-haut">
          <div>
            <div className="dg-nom">{d.nom}</div>
            <div className="dg-date">
              Scannée le{" "}
              {jourFr(new Date(d.le))} à{" "}
              {new Date(d.le).toLocaleTimeString("fr-CH", {
                hour: "2-digit",
                minute: "2-digit",
                timeZone: "Europe/Zurich",
              })}
            </div>
          </div>
          <button type="button" className="dg-refaire" onClick={refaire}>
            Scanner à nouveau
          </button>
        </div>
        <p className="dg-score">
          <b>{bons}</b> points sur {total} en ordre
        </p>
        <span className="dg-jauge" aria-hidden="true">
          <i style={{ width: `${(bons / total) * 100}%` }} />
        </span>
        <p className="dg-reste">
          {d.defauts.length === 0 ? "Aucun problème trouvé" : `${pluriel(d.defauts.length, "problème")} à corriger`}
          {aVerifier > 0 && `, ${pluriel(aVerifier, "point")} à vérifier`}
        </p>
        <div className="dg-mots">
          {THEMES.map((t) => (
            <TuileMot key={t} theme={t} controles={controles} onOuvrir={() => voirTheme(t)} />
          ))}
        </div>
      </div>

      <div ref={vuesRef} className="filter-row dg-vues" role="group" aria-label="Partie du rapport affichée">
        {vues.map(([cle, nom, n]) => (
          <button
            key={cle}
            type="button"
            className={`pill${vue === cle ? " active" : ""}`}
            aria-pressed={vue === cle}
            onClick={() => setVue(cle)}
          >
            {nom}
            {n !== null && ` ${n}`}
          </button>
        ))}
      </div>

      {vue === "problemes" && (
        <>
          {d.defauts.length === 0 && (
            <div className="card">
              <p className="dg-texte">
                Google ne montre aucun problème sur votre fiche. Le programme vous dit comment garder
                votre place.
              </p>
            </div>
          )}
          {d.defauts.map((x, i) => (
            <CarteDefaut
              key={x.id}
              numero={i + 1}
              defaut={x}
              profileId={profileId}
              onDemanderAvis={onDemanderAvis}
              onRefaire={refaire}
              abonne={d.compte.abonne}
            />
          ))}
          {iaPossible && (
            <div className="card">
              <p className="dg-mot">Visibilité IA</p>
              <h3 className="dg-question">Et l&apos;IA, vous conseille-t-elle ?</h3>
              <p className="dg-texte">
                De plus en plus de clients demandent à une IA qui appeler. Nous lui posons trois
                questions, comme un client. Cette première mesure est offerte.
              </p>
              <ActionFiche
                action={DEMANDER_IA}
                profileId={profileId}
                onDemanderAvis={onDemanderAvis}
                onRefaire={refaire}
              />
            </div>
          )}
          <button type="button" className="btn secondary dg-suite" onClick={voirProgramme}>
            Voir le programme, étape par étape
          </button>
        </>
      )}

      {vue === "programme" && (
        <ProgrammeFiche
          programme={d.programme}
          faites={faites}
          erreur={erreurCoche}
          profileId={profileId}
          onCocher={cocher}
          onDemanderAvis={onDemanderAvis}
          onRefaire={refaire}
        />
      )}

      {vue === "controles" && <ListeControles controles={controles} />}

      <PourquoiAbonner diagnostic={d} controles={controles} />

      <p className="dg-source">
        Données <SourceGoogle />. Google ne nous montre pas votre description ni vos services&nbsp;:
        vous les cochez vous-même dans le programme.
      </p>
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

const SIGNES: Record<Controle["etat"], { signe: string; lu: string }> = {
  bon: { signe: "✓", lu: "En ordre" },
  probleme: { signe: "!", lu: "Problème" },
  a_verifier: { signe: "?", lu: "À vérifier" },
};

/** Un des quatre mots, et où en est l'entreprise. Touché, il ouvre le détail. */
function TuileMot({
  theme,
  controles,
  onOuvrir,
}: {
  theme: Theme;
  controles: Controle[];
  onOuvrir: () => void;
}) {
  const siens = controles.filter((c) => c.theme === theme);
  const bons = siens.filter((c) => c.etat === "bon").length;
  const ia = theme === "Visibilité IA";
  const resultat =
    siens.length === 0
      ? ia ? "Non mesurable" : "Aucune recherche suivie"
      : ia
        ? siens[0].constat
        : `${bons} sur ${siens.length} en ordre`;
  return (
    <button type="button" className="dg-tuile" onClick={onOuvrir} disabled={siens.length === 0}>
      <span className="dg-tuile-mot">{theme}</span>
      <span className="dg-tuile-etat">{resultat}</span>
    </button>
  );
}

function ListeControles({ controles }: { controles: Controle[] }) {
  return (
    <div className="card dg-controles">
      {THEMES.map((theme) => {
        const lignes = controles.filter((c) => c.theme === theme);
        if (lignes.length === 0) return null;
        return (
          <section key={theme} id={ancre(theme)}>
            <h3 className="dg-theme">{theme}</h3>
            <p className="dg-clair">{EN_CLAIR[theme]}</p>
            <ul>
              {lignes.map((c) => (
                <li key={c.id}>
                  <span className={`dg-signe ${c.etat}`} role="img" aria-label={SIGNES[c.etat].lu}>
                    {SIGNES[c.etat].signe}
                  </span>
                  <span className="dg-controle-nom">{c.nom}</span>
                  <span className="dg-controle-constat">{c.constat}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function CarteDefaut({
  numero,
  defaut: x,
  profileId,
  onDemanderAvis,
  onRefaire,
  abonne,
}: {
  numero: number;
  defaut: Defaut;
  profileId: string;
  onDemanderAvis: () => void;
  onRefaire: () => void;
  abonne: boolean;
}) {
  const avecNous = abonne ? null : avecAbonnement(x.id);
  const max = Math.max(1, ...(x.comparaison?.map((c) => c.avis) ?? []));

  return (
    <details className="card dg-defaut" open={numero === 1}>
      <summary className="dg-titre">
        <span className="dg-numero" aria-hidden="true">
          {numero}
        </span>
        <span>
          <span className="dg-mot">{themeDuDefaut(x.id)}</span>
          {x.titre}
        </span>
      </summary>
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
        <ActionFiche
          action={x.action}
          profileId={profileId}
          onDemanderAvis={onDemanderAvis}
          onRefaire={onRefaire}
        />
      )}

      {avecNous && (
        <p className="dg-nous">
          <b>Avec votre abonnement</b>
          {avecNous}
        </p>
      )}
    </details>
  );
}
