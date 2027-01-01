"use client";

import { useState } from "react";

interface Proposition {
  nom: string;
  adresse: string | null;
  jeton: string;
  motCle: string;
}

/**
 * Retrouver sa fiche Google par son nom et sa ville.
 *
 * Deux temps : on montre ce qu'on a trouvé, l'artisan confirme. Rattacher
 * d'office la première réponse de Google mettrait un jour la position d'un
 * homonyme sur son tableau de bord.
 */
export default function RechercheFiche({
  nomInitial,
  onRattachee,
}: {
  nomInitial: string;
  onRattachee: () => void;
}) {
  const [nom, setNom] = useState(nomInitial);
  const [ville, setVille] = useState("");
  const [trouvee, setTrouvee] = useState<Proposition | null>(null);
  const [motCle, setMotCle] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function appeler<T>(url: string, corps: object): Promise<T | null> {
    setErreur(null);
    setOccupe(true);
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(corps),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) return d as T;
      setErreur(d.error ?? "La demande n'a pas abouti. Réessayez.");
    } catch {
      setErreur("Connexion impossible. Vérifiez votre réseau.");
    } finally {
      setOccupe(false);
    }
    return null;
  }

  async function chercher(e: React.FormEvent) {
    e.preventDefault();
    const p = await appeler<Proposition>("/api/fiche/rechercher", { nom, ville });
    if (!p) return;
    setTrouvee(p);
    setMotCle(p.motCle);
  }

  async function confirmer(e: React.FormEvent) {
    e.preventDefault();
    if (!trouvee) return;
    const ok = await appeler("/api/fiche/rattacher", { jeton: trouvee.jeton, motCle });
    if (ok) onRattachee();
  }

  if (trouvee) {
    return (
      <form className="card fiche-trouvee" onSubmit={confirmer}>
        <div className="fiche-question">C&apos;est bien la vôtre&nbsp;?</div>
        <div className="fiche-nom">{trouvee.nom}</div>
        {trouvee.adresse && <div className="fiche-adresse">{trouvee.adresse}</div>}

        <div className="field fiche-motcle">
          <label className="field-label" htmlFor="fiche-motcle">
            Que tapent vos clients dans Google pour vous trouver&nbsp;?
          </label>
          <input
            id="fiche-motcle"
            className="field-control"
            required
            maxLength={80}
            value={motCle}
            onChange={(e) => setMotCle(e.target.value)}
            placeholder="plombier sion"
          />
          <p className="field-desc">
            Votre métier et votre ville suffisent. C&apos;est sur ces mots que nous mesurons votre
            position.
          </p>
        </div>

        {erreur && (
          <p className="ob-erreur" role="alert">
            {erreur}
          </p>
        )}
        <div className="ob-actions">
          <button
            type="button"
            className="btn secondary"
            disabled={occupe}
            onClick={() => {
              setTrouvee(null);
              setErreur(null);
            }}
          >
            Non, chercher encore
          </button>
          <button type="submit" className="btn" disabled={occupe || !motCle.trim()}>
            {occupe ? "Un instant…" : "Oui, c'est ma fiche"}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form className="card" onSubmit={chercher}>
      <div className="field">
        <label className="field-label" htmlFor="fiche-nom">
          Nom sur Google Maps
        </label>
        <input
          id="fiche-nom"
          className="field-control"
          required
          maxLength={150}
          value={nom}
          onChange={(e) => setNom(e.target.value)}
        />
      </div>
      <div className="field">
        <label className="field-label" htmlFor="fiche-ville">
          Ville
        </label>
        <input
          id="fiche-ville"
          className="field-control"
          required
          maxLength={100}
          value={ville}
          onChange={(e) => setVille(e.target.value)}
          placeholder="Sion"
        />
      </div>
      {erreur && (
        <p className="ob-erreur" role="alert">
          {erreur}
        </p>
      )}
      <button type="submit" className="btn fiche-chercher" disabled={occupe}>
        {occupe ? "Recherche…" : "Retrouver ma fiche"}
      </button>
    </form>
  );
}
