"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface Fiche {
  id: string;
  nom: string;
  ville: string;
  geree: boolean;
}
interface Avis {
  id: string;
  entreprise: string;
  auteur: string;
  note: number;
  texte: string | null;
  reponse: string;
  accepte: boolean;
  demandeLe: string | null;
}

const etoiles = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);

export default function AvisAdmin({ fiches, avis }: { fiches: Fiche[]; avis: Avis[] }) {
  const router = useRouter();
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);

  async function appeler(methode: "POST" | "PATCH", corps: object, succes: string) {
    setOccupe(true);
    setMessage(null);
    const r = await fetch("/api/admin/avis", {
      method: methode,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(corps),
    }).catch(() => null);
    const d = (await r?.json().catch(() => null)) as { error?: string; envoye?: boolean } | null;
    setOccupe(false);
    if (!r?.ok) {
      setMessage({ ok: false, texte: d?.error ?? "Pas de connexion." });
      return false;
    }
    setMessage(
      d?.envoye === false
        ? { ok: false, texte: "Réponse écrite, mais l'e-mail n'est pas parti. Relancez-le plus bas." }
        : { ok: true, texte: succes },
    );
    router.refresh();
    return true;
  }

  const aPublier = avis.filter((a) => a.accepte);
  const enAttente = avis.filter((a) => !a.accepte);
  const gerees = fiches.filter((f) => f.geree);

  const carte = (a: Avis) => (
    <>
      <div className="admin-qui">
        <span className="pb-pastille" aria-hidden="true">
          {a.auteur.trim().charAt(0).toUpperCase()}
        </span>
        <div>
          <h3>{a.auteur}</h3>
          <p>{a.entreprise}</p>
        </div>
      </div>
      <p className="admin-etoiles" role="img" aria-label={`${a.note} étoiles sur 5`}>
        {etoiles(a.note)}
      </p>
      <p className="pb-message">{a.texte ?? "Une note, sans texte."}</p>
      <p className="avis-reponse">{a.reponse}</p>
    </>
  );

  return (
    <>
      {message && (
        <p className={message.ok ? "da-succes" : "ob-erreur"} role={message.ok ? "status" : "alert"}>
          {message.texte}
        </p>
      )}

      <section className="admin-bloc">
        <h2 className="admin-section">
          À publier sur Google <span className="admin-compte">{aPublier.length}</span>
        </h2>
        {aPublier.length === 0 && <p className="admin-vide">Rien à publier.</p>}
        {aPublier.map((a) => (
          <div key={a.id} className="card avis-carte">
            {carte(a)}
            <div className="as-boutons">
              <button
                className="btn secondary"
                onClick={() =>
                  void navigator.clipboard.writeText(a.reponse).then(
                    () => setMessage({ ok: true, texte: "Copiée. Collez-la sous l'avis, sur Google." }),
                    () => setMessage({ ok: false, texte: "Copie impossible, sélectionnez le texte." }),
                  )
                }
              >
                Copier
              </button>
              <a
                className="btn secondary"
                href="https://business.google.com/locations"
                target="_blank"
                rel="noopener"
              >
                Ouvrir Google
              </a>
              <button
                className="btn"
                disabled={occupe}
                onClick={() =>
                  void appeler("PATCH", { avisId: a.id, action: "publiee" }, "Marquée en ligne.")
                }
              >
                C&apos;est en ligne
              </button>
            </div>
          </div>
        ))}
      </section>

      <section className="admin-bloc">
        <h2 className="admin-section">Nouvel avis lu sur Google</h2>
        {gerees.length === 0 ? (
          <p className="admin-vide">
            Aucun client ne nous a encore ajoutés comme gestionnaire. Cochez-le plus bas dès que
            c&apos;est fait.
          </p>
        ) : (
          <form
            className="card da-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = e.currentTarget;
              void appeler(
                "POST",
                Object.fromEntries(new FormData(f)),
                "Réponse écrite et envoyée au client.",
              ).then((ok) => ok && f.reset());
            }}
          >
            <label className="field-label" htmlFor="aa-fiche">
              Entreprise
            </label>
            <select id="aa-fiche" name="ficheId" className="field-control" required>
              {gerees.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nom}, {f.ville}
                </option>
              ))}
            </select>
            <label className="field-label" htmlFor="aa-note">
              Étoiles
            </label>
            <select id="aa-note" name="note" className="field-control" required defaultValue="">
              <option value="" disabled>
                Choisir
              </option>
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {etoiles(n)}
                </option>
              ))}
            </select>
            <label className="field-label" htmlFor="aa-auteur">
              Nom affiché
            </label>
            <input id="aa-auteur" name="auteur" className="field-control" maxLength={120} />
            <label className="field-label" htmlFor="aa-texte">
              Texte de l&apos;avis
            </label>
            <textarea
              id="aa-texte"
              name="texte"
              className="field-control as-reponse"
              rows={4}
              maxLength={4000}
              placeholder="Vide si l'avis n'a que des étoiles"
            />
            <button className="btn" disabled={occupe}>
              {occupe ? "Un instant…" : "Écrire la réponse et demander le OK"}
            </button>
          </form>
        )}
      </section>

      <section className="admin-bloc">
        <h2 className="admin-section">
          En attente du OK du client <span className="admin-compte">{enAttente.length}</span>
        </h2>
        {enAttente.length === 0 && <p className="admin-vide">Personne à attendre.</p>}
        {enAttente.map((a) => (
          <div key={a.id} className="card avis-carte">
            {carte(a)}
            <div className="as-boutons">
              <button
                className="btn secondary"
                disabled={occupe}
                onClick={() =>
                  void appeler("PATCH", { avisId: a.id, action: "relancer" }, "E-mail renvoyé.")
                }
              >
                Renvoyer l&apos;e-mail
                {a.demandeLe &&
                  ` (envoyé le ${new Date(a.demandeLe).toLocaleDateString("fr-CH", { timeZone: "Europe/Zurich" })})`}
              </button>
            </div>
          </div>
        ))}
      </section>

      <section className="admin-bloc">
        <h2 className="admin-section">Qui nous a ajoutés comme gestionnaire ?</h2>
        {fiches.length === 0 ? (
          <p className="admin-vide">Aucune fiche active.</p>
        ) : (
          <div className="card">
            {fiches.map((f) => (
              <label key={f.id} className="admin-ligne">
                <span className="admin-label">
                  {f.nom}, {f.ville}
                </span>
                <input
                  type="checkbox"
                  checked={f.geree}
                  disabled={occupe}
                  onChange={(e) =>
                    void appeler("PATCH", { ficheId: f.id, gestionnaire: e.target.checked }, "Enregistré.")
                  }
                />
              </label>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
