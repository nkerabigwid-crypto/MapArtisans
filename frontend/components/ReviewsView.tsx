"use client";

import { useState } from "react";
import type { GoogleProfile, Review, ReviewStatus } from "@/lib/data";

interface ReviewsViewProps {
  reviews: Review[];
  profileId: string;
  onOpenReview: (id: string) => void;
  /** Relit les données du serveur. */
  onChange: () => void;
  /** Nous lisons et publions pour lui : compte relié, ou gestionnaire ajouté. */
  geres: boolean;
  google: GoogleProfile;
  googleDisponible: boolean;
  /** Adresse Google à ajouter. `null` : il doit nous la demander. */
  emailGestion: string | null;
}

export const ETAT_AVIS: Record<ReviewStatus, { texte: string; ton: string }> = {
  needs_review: { texte: "À valider", ton: "warn" },
  approved: { texte: "Bientôt en ligne", ton: "good" },
  published: { texte: "Répondu", ton: "good" },
  no_reply: { texte: "Sans réponse", ton: "" },
};

const etoiles = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);

export default function ReviewsView({
  reviews,
  profileId,
  onOpenReview,
  onChange,
  geres,
  google,
  googleDisponible,
  emailGestion,
}: ReviewsViewProps) {
  const [filtre, setFiltre] = useState<"tous" | "a_valider">("tous");
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);

  const aValider = reviews.filter((r) => r.status === "needs_review");
  const visibles = filtre === "tous" ? reviews : aValider;

  async function ajouter(formulaire: HTMLFormElement) {
    const v = Object.fromEntries(new FormData(formulaire));
    setOccupe(true);
    setMessage(null);
    const reponse = await fetch("/api/avis/reponse", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ficheId: profileId, ...v }),
    }).catch(() => null);
    const d = (await reponse?.json().catch(() => null)) as { id?: string; error?: string } | null;
    setOccupe(false);
    if (!reponse?.ok || !d?.id) {
      setMessage({ ok: false, texte: d?.error ?? "Pas de connexion. Réessayez." });
      return;
    }
    formulaire.reset();
    setMessage({ ok: true, texte: "La réponse est écrite. Relisez-la ci-dessous." });
    onChange();
  }

  return (
    <section className="view" aria-label="Avis">
      {google.google_coupe && (
        <div className="card as-annonce">
          <p>Google ne nous laisse plus lire vos avis. Reconnectez votre compte pour reprendre.</p>
          {googleDisponible && (
            <a className="btn" href="/api/auth/google">
              Reconnecter
            </a>
          )}
        </div>
      )}
      {reviews.length > 0 && (
        <>
          <div className="filter-row" role="group" aria-label="Filtrer les avis">
            <button
              className={`pill${filtre === "tous" ? " active" : ""}`}
              aria-pressed={filtre === "tous"}
              onClick={() => setFiltre("tous")}
            >
              Tous
            </button>
            <button
              className={`pill${filtre === "a_valider" ? " active" : ""}`}
              aria-pressed={filtre === "a_valider"}
              onClick={() => setFiltre("a_valider")}
            >
              À valider {aValider.length > 0 ? `(${aValider.length})` : ""}
            </button>
          </div>
          <div className="card">
            {visibles.length === 0 ? (
              <div className="empty-state">Rien à valider pour le moment.</div>
            ) : (
              visibles.map((r) => (
                <button
                  key={r.id}
                  id={`review-trigger-${r.id}`}
                  className="review-item"
                  onClick={() => onOpenReview(r.id)}
                >
                  <div className="meta">
                    <span className="stars" role="img" aria-label={`${r.rating} étoiles sur 5`}>
                      {etoiles(r.rating)}
                    </span>
                    <span className="excerpt">{r.comment || r.reviewer_name}</span>
                  </div>
                  <span className={`badge ${ETAT_AVIS[r.status].ton}`}>
                    {ETAT_AVIS[r.status].texte}
                  </span>
                </button>
              ))
            )}
          </div>
        </>
      )}

      {/* Compte relié : ses avis arrivent seuls, rien à coller. */}
      {(!google.google_connected || google.google_coupe) && (
        <>
          <div className="section-label">Répondre à un avis</div>
          <div className="card">
            <form
              className="da-form"
              onSubmit={(e) => {
                e.preventDefault();
                void ajouter(e.currentTarget);
              }}
            >
              <p className="as-aide">
                {geres
                  ? "Nous lisons vos avis pour vous. Un avis vous presse ? Collez-le ici."
                  : "Copiez l'avis depuis Google et collez-le ici : la réponse s'écrit toute seule."}
              </p>
              <label className="field-label" htmlFor="avis-note">
                Combien d&apos;étoiles ?
              </label>
              <select id="avis-note" name="note" className="field-control" required defaultValue="">
                <option value="" disabled>
                  Choisir
                </option>
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {etoiles(n)}
                  </option>
                ))}
              </select>
              <label className="field-label" htmlFor="avis-auteur">
                Prénom ou nom affiché
              </label>
              <input
                id="avis-auteur"
                name="auteur"
                className="field-control"
                maxLength={120}
                autoComplete="off"
              />
              <label className="field-label" htmlFor="avis-texte">
                Ce qu&apos;il a écrit
              </label>
              <textarea
                id="avis-texte"
                name="texte"
                className="field-control as-reponse"
                rows={3}
                maxLength={4000}
                placeholder="Laissez vide s'il n'a mis que des étoiles"
              />
              <button type="submit" className="btn" disabled={occupe}>
                {occupe ? "La réponse s'écrit…" : "Écrire la réponse"}
              </button>
              {message && (
                <p
                  className={message.ok ? "da-succes" : "ob-erreur"}
                  role={message.ok ? "status" : "alert"}
                >
                  {message.texte}
                </p>
              )}
            </form>
          </div>
        </>
      )}

      <div className="section-label">Nous confier vos avis</div>
      <div className="card">
        {!geres && googleDisponible ? (
          <div className="as-annonce">
            <p>
              Connectez le compte Google qui gère votre fiche : vos avis arrivent ici tout seuls,
              vous dites OK à la réponse et elle part sur Google.
            </p>
            <a className="btn" href="/api/auth/google">
              Connecter
            </a>
          </div>
        ) : geres ? (
          <p className="as-aide">
            C&apos;est en place. À chaque nouvel avis, vous recevez notre réponse par e-mail. Vous
            dites OK, nous la publions.
          </p>
        ) : (
          <>
            <p className="as-aide">
              Ajoutez-nous comme gestionnaire de votre fiche : nous lisons vos avis, vous recevez
              la réponse par e-mail, vous dites OK et nous la publions.
            </p>
            <ol className="avis-etapes">
              <li>Cherchez le nom de votre entreprise sur Google, avec votre compte Google.</li>
              <li>
                Ouvrez les trois points, puis « Paramètres de la fiche » et « Utilisateurs et
                accès ».
              </li>
              <li>
                {emailGestion ? (
                  <>
                    Ajoutez <strong>{emailGestion}</strong> avec le rôle « Gestionnaire ».
                  </>
                ) : (
                  <>Écrivez-nous : nous vous donnons l&apos;adresse à ajouter, rôle « Gestionnaire ».</>
                )}
              </li>
            </ol>
            <p className="as-aide">
              Vous restez propriétaire. Votre mot de passe reste chez vous, et vous nous retirez
              quand vous voulez.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
