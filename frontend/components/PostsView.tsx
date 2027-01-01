"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PLANS, type Post } from "@/lib/data";
import { lienWhatsApp } from "@/lib/partage";
import { PhoneIcon, PostsIcon } from "./icons";

interface PostsViewProps {
  profileId: string | null;
  posts: Post[];
  /** Nom affiché dans l'exemple. */
  nom: string;
  /** Les publications sont incluses dans Professionnel. */
  incluses: boolean;
}

const SUJETS = [
  { tag: "intervention", libelle: "Une intervention récente", aide: "Quoi, et dans quelle commune ?" },
  { tag: "conseil", libelle: "Un conseil d'entretien", aide: "Sur quoi ? (facultatif)" },
  { tag: "saison", libelle: "Un rappel de saison", aide: "Lequel ? (facultatif)" },
  { tag: "urgence", libelle: "Votre disponibilité en urgence", aide: "Quand êtes-vous joignable ?" },
  { tag: "zone", libelle: "Les communes où vous travaillez", aide: "Lesquelles ?" },
];

const PRIX = PLANS.find((p) => p.id === "professionnel")!.amount;

const ETAPES = [
  { titre: "Nous l'écrivons", texte: "Un conseil, un rappel de saison, une intervention récente." },
  { titre: "Vous dites OK", texte: "Vous la relisez par e-mail ou WhatsApp. Sans votre accord, rien ne part." },
  { titre: "Nous la mettons en ligne", texte: "Sur votre fiche Google, votre page Facebook et votre compte Instagram." },
];

/** Sujets qui affirment un fait : sans lui, le texte serait inventé. */
const PRECISION_OBLIGATOIRE = new Set(["intervention", "urgence", "zone"]);

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("fr-CH", { day: "numeric", month: "long" });
}

/**
 * Publications prêtes à relire.
 *
 * MapArtisans écrit, l'artisan publie : Google n'ouvre pas encore la publication
 * à notre application. L'écran le dit, et donne trois façons de récupérer le
 * texte — copier, WhatsApp, e-mail.
 */
export default function PostsView({ profileId, posts, nom, incluses }: PostsViewProps) {
  const router = useRouter();
  const [sujet, setSujet] = useState("conseil");
  const [precisions, setPrecisions] = useState("");
  const [occupe, setOccupe] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [infos, setInfos] = useState<Record<string, string>>({});

  const choisi = SUJETS.find((s) => s.tag === sujet)!;
  const dire = (id: string, texte: string) => setInfos((m) => ({ ...m, [id]: texte }));

  async function appeler(url: string, corps: object, cle: string) {
    setOccupe(cle);
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(corps),
      });
      const d = await r.json().catch(() => ({}));
      return r.ok
        ? { ok: true as const, d }
        : { ok: false as const, message: (d.error as string) ?? "La demande a échoué." };
    } catch {
      return { ok: false as const, message: "Connexion impossible. Vérifiez votre réseau." };
    } finally {
      setOccupe(null);
    }
  }

  async function creer(e: React.FormEvent) {
    e.preventDefault();
    setErreur(null);
    const r = await appeler("/api/posts", { ficheId: profileId, sujet, precisions }, "creer");
    if (!r.ok) {
      setErreur(r.message);
      return;
    }
    setPrecisions("");
    router.refresh();
  }

  async function copier(p: Post) {
    try {
      await navigator.clipboard.writeText(p.content);
      dire(p.id, "Texte copié. Collez-le dans une nouvelle publication de votre fiche Google.");
    } catch {
      dire(p.id, "La copie a échoué. Sélectionnez le texte à la main.");
    }
  }

  async function parEmail(p: Post) {
    const r = await appeler("/api/posts/envoyer", { ficheId: profileId, postId: p.id }, p.id);
    dire(p.id, r.ok ? `Envoyé à ${r.d.adresse}.` : r.message);
  }

  async function autreTexte(p: Post) {
    const r = await appeler(
      "/api/posts",
      { ficheId: profileId, sujet: p.topic_tag, postId: p.id },
      p.id,
    );
    dire(p.id, r.ok ? "Voici un autre texte." : r.message);
    if (r.ok) router.refresh();
  }

  if (!incluses) {
    return (
      <section className="view" aria-label="Publications">
        <div className="dg-tete">
          <span className="pb-icone" aria-hidden="true">
            <PostsIcon />
          </span>
          <h2 className="pb-titre">Une publication par semaine, sans l&apos;écrire</h2>
          <p className="pb-texte">
            Vos clients voient une entreprise active, sur Google, Facebook et Instagram.
          </p>
          <a className="btn pb-bouton" href="/abonnement">
            Voir la formule Professionnel
          </a>
          <p className="pb-prix">{PRIX} CHF par mois. Vous arrêtez quand vous voulez.</p>
          {/* Sous le prix, et non au-dessus : 149 CHF ne l'achètent pas encore. */}
          <div className="pb-bientot">
            <span className="pb-icone" aria-hidden="true">
              <PhoneIcon />
            </span>
            <div>
              <p className="pb-etiquette">Bientôt</p>
              <h3>Un assistant répond à votre téléphone</h3>
              <p>
                Vous êtes en plein travail ? Il répond, note le rendez-vous et vous alerte par SMS.
              </p>
            </div>
          </div>
        </div>

        <figure className="card pb-exemple">
          <figcaption className="dg-mot">Exemple</figcaption>
          <div className="pb-auteur">
            <span className="pb-pastille" aria-hidden="true">
              {nom.charAt(0).toUpperCase()}
            </span>
            <b>{nom}</b>
          </div>
          <p className="pb-message">
            Besoin d&apos;un rendez-vous cette semaine ? Un appel ou un message suffit, nous vous
            répondons.
          </p>
          <ul className="pb-reseaux" aria-label="Mise en ligne sur">
            <li>Google</li>
            <li>Facebook</li>
            <li>Instagram</li>
          </ul>
        </figure>

        <div className="card">
          <h3 className="pb-sous-titre">Comment ça se passe</h3>
          <ol className="pb-etapes">
            {ETAPES.map((e, i) => (
              <li key={e.titre}>
                <span className="pg-numero" aria-hidden="true">
                  {i + 1}
                </span>
                <div>
                  <h4>{e.titre}</h4>
                  <p>{e.texte}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>
    );
  }

  if (!profileId) {
    return (
      <section className="view" aria-label="Publications">
        <div className="section-label">Publications</div>
        <p className="vue-vide">
          Retrouvez d&apos;abord votre fiche Google dans l&apos;accueil. Nous vous écrirons ensuite
          une publication par semaine.
        </p>
      </section>
    );
  }

  const tries = [...posts].sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at));

  return (
    <section className="view" aria-label="Publications">
      <div className="section-label">Nouvelle publication</div>
      <form className="card da-form" onSubmit={creer}>
        <label className="field-label" htmlFor="post-sujet">
          De quoi parler ?
        </label>
        <select
          id="post-sujet"
          className="field-control"
          value={sujet}
          onChange={(e) => setSujet(e.target.value)}
        >
          {SUJETS.map((s) => (
            <option key={s.tag} value={s.tag}>
              {s.libelle}
            </option>
          ))}
        </select>
        <label className="field-label" htmlFor="post-precisions">
          {choisi.aide}
        </label>
        <input
          id="post-precisions"
          className="field-control"
          maxLength={300}
          required={PRECISION_OBLIGATOIRE.has(sujet)}
          value={precisions}
          onChange={(e) => setPrecisions(e.target.value)}
        />
        {erreur && (
          <p className="ob-erreur" role="alert">
            {erreur}
          </p>
        )}
        <button type="submit" className="btn" disabled={occupe !== null}>
          {occupe === "creer" ? "Écriture…" : "Écrire la publication"}
        </button>
      </form>

      <div className="section-label">À relire et mettre en ligne</div>
      {tries.length === 0 ? (
        <p className="vue-vide">
          Votre première publication arrive par e-mail lundi matin. Vous pouvez aussi en demander
          une maintenant.
        </p>
      ) : (
        <div className="card">
          {tries.map((p) => (
            <article key={p.id} className="post-item">
              <div className="content post-texte">{p.content}</div>
              <div className="post-meta">
                <span className="date">{formatDate(p.scheduled_at)}</span>
              </div>
              <div className="post-actions">
                <button type="button" className="btn" onClick={() => void copier(p)}>
                  Copier
                </button>
                <a
                  className="btn secondary"
                  href={lienWhatsApp(p.content)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  WhatsApp
                </a>
                <button
                  type="button"
                  className="btn secondary"
                  disabled={occupe !== null}
                  onClick={() => void parEmail(p)}
                >
                  E-mail
                </button>
                {/* Pas de « autre texte » pour un sujet factuel : la précision
                    donnée à la création n'est pas conservée, le modèle
                    l'inventerait. */}
                {!PRECISION_OBLIGATOIRE.has(p.topic_tag) && (
                  <button
                    type="button"
                    className="btn secondary"
                    disabled={occupe !== null}
                    onClick={() => void autreTexte(p)}
                  >
                    {occupe === p.id ? "Un instant…" : "Autre texte"}
                  </button>
                )}
              </div>
              {infos[p.id] && (
                <p className="clients-message" role="status">
                  {infos[p.id]}
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
