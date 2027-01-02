"use client";

import { useState } from "react";
import type { AvisDisparu, GoogleProfile, Review, ReviewStatus } from "@/lib/data";
import Bandeau, { Etapes } from "./Bandeau";
import { StarIcon } from "./icons";

interface ReviewsViewProps {
  reviews: Review[];
  disparus: AvisDisparu[];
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

const ETAPES = [
  { titre: "Un client laisse un avis", texte: "Nous le lisons sur votre fiche Google." },
  { titre: "Nous écrivons la réponse", texte: "Vous la recevez par e-mail." },
  {
    titre: "Vous dites OK",
    texte: "Nous la publions sur Google. Sans votre accord, rien ne part.",
  },
];

const pluriel = (n: number, un: string, des: string) => (n === 1 ? un : `${n} ${des}`);

/** Ce que l'artisan doit savoir en ouvrant l'écran, le plus pressé d'abord. */
function resume(reviews: Review[], geres: boolean): { titre: string; texte: string } {
  const nombre = (s: ReviewStatus) => reviews.filter((r) => r.status === s).length;
  const suite = geres
    ? "Au prochain avis, nous écrivons la réponse et vous dites OK."
    : "Un nouvel avis\u00a0? Collez-le plus bas, la réponse s'écrit toute seule.";
  if (reviews.length === 0)
    return {
      titre: "Une réponse à chaque avis",
      texte: geres
        ? "Vos avis arrivent ici tout seuls. Vous dites OK, la réponse part."
        : "Collez un avis\u00a0: la réponse s'écrit toute seule, et vous la relisez.",
    };
  if (nombre("needs_review") > 0)
    return {
      titre: pluriel(
        nombre("needs_review"),
        "Une réponse attend votre OK",
        "réponses attendent votre OK",
      ),
      texte: "Ouvrez l'avis, relisez notre réponse, dites OK.",
    };
  if (nombre("no_reply") > 0)
    return {
      titre: pluriel(nombre("no_reply"), "Un avis sans réponse", "avis sans réponse"),
      texte: "Ouvrez-le\u00a0: nous écrivons la réponse, vous la relisez.",
    };
  if (nombre("approved") > 0)
    return {
      titre: pluriel(
        nombre("approved"),
        "Une réponse bientôt en ligne",
        "réponses bientôt en ligne",
      ),
      texte: suite,
    };
  return {
    titre: pluriel(reviews.length, "Votre avis a sa réponse", "avis, tous ont une réponse"),
    texte: suite,
  };
}

const jour = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-CH", {
    timeZone: "Europe/Zurich",
    day: "numeric",
    month: "long",
  });

const etoiles = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);

export default function ReviewsView({
  reviews,
  disparus,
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
      <Bandeau icone={<StarIcon />} {...resume(reviews, geres)}>
        {aValider.length > 0 && (
          <button
            type="button"
            className="btn pb-bouton"
            onClick={() => onOpenReview(aValider[0].id)}
          >
            Relire {aValider.length > 1 ? "la première" : "la réponse"}
          </button>
        )}
      </Bandeau>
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
                  <span className="avis-haut">
                    <span className="stars" role="img" aria-label={`${r.rating} étoiles sur 5`}>
                      {etoiles(r.rating)}
                    </span>
                    <span className={`badge ${ETAT_AVIS[r.status].ton}`}>
                      {ETAT_AVIS[r.status].texte}
                    </span>
                  </span>
                  <span className="avis-nom">{r.reviewer_name || "Client Google"}</span>
                  {r.comment && <span className="excerpt">{r.comment}</span>}
                </button>
              ))
            )}
          </div>
        </>
      )}

      {disparus.length > 0 && (
        <>
          <div className="section-label">Disparus de Google</div>
          <div className="card">
            <p className="as-aide">
              Google ne dit pas pourquoi&nbsp;: il les a retirés pour ses règles, ou leur auteur les
              a effacés. Notre copie disparaît au bout d&apos;un mois au plus.
            </p>
            {disparus.map((r) => (
              <div key={r.id} className="review-item review-item--lu">
                <span className="avis-haut">
                  <span className="stars" role="img" aria-label={`${r.rating} étoiles sur 5`}>
                    {etoiles(r.rating)}
                  </span>
                  <span className="badge warn">Depuis le {jour(r.disparu_le)}</span>
                </span>
                <span className="avis-nom">{r.reviewer_name}</span>
                {r.comment && <span className="excerpt">{r.comment}</span>}
              </div>
            ))}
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
                  ? "Nous lisons vos avis pour vous. Un avis vous presse\u00a0? Collez-le ici."
                  : "Copiez l'avis depuis Google et collez-le ici : la réponse s'écrit toute seule."}
              </p>
              <label className="field-label" htmlFor="avis-note">
                Combien d&apos;étoiles&nbsp;?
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

      {geres ? (
        <Etapes etapes={ETAPES} />
      ) : (
        <>
          <div className="section-label">Nous confier vos avis</div>
          <div className="card">
            {googleDisponible ? (
              <div className="as-annonce">
                <p>
                  Connectez le compte Google qui gère votre fiche : vos avis arrivent ici tout
                  seuls, vous dites OK à la réponse et elle part sur Google.
                </p>
                <a className="btn" href="/api/auth/google">
                  Connecter
                </a>
              </div>
            ) : (
              <>
                <p className="as-aide">
                  Ajoutez-nous comme gestionnaire de votre fiche : nous lisons vos avis, vous
                  recevez la réponse par e-mail, vous dites OK et nous la publions.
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
                      <>
                        Écrivez-nous : nous vous donnons l&apos;adresse à ajouter, rôle «
                        Gestionnaire ».
                      </>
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
        </>
      )}
    </section>
  );
}
