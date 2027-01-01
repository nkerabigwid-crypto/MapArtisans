"use client";

import { useCallback, useEffect, useState } from "react";
import { faqParDefaut } from "@/lib/faq";
import Bandeau from "./Bandeau";
import { ChatIcon } from "./icons";

interface Faq {
  id: string;
  question: string;
  reponse: string | null;
  fois: number;
}

interface Etat {
  isActive: boolean;
  faqContext: string | null;
  messagesAujourdhui: number;
  site: { url: string; pages: number; caracteres: number; luLe: string } | null;
  faq: Faq[];
  lien: string;
  script: string;
}

const RESEAU = "Connexion impossible. Vérifiez votre réseau.";

/**
 * Réglage de l'assistant : ce qu'il sait, ce qu'il n'a pas su, où il répond.
 *
 * Les questions restées sans réponse viennent EN PREMIER : c'est la seule chose
 * de cet écran qui change d'une semaine à l'autre, et celle qui le rend meilleur.
 */
export default function AssistantView({
  profileId,
  metier,
  onChange,
}: {
  profileId: string;
  metier: string;
  onChange: () => void;
}) {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);
  const [ajout, setAjout] = useState({ question: "", reponse: "" });

  const reglages = `/api/assistant/reglages?ficheId=${encodeURIComponent(profileId)}`;

  const relire = useCallback(async () => {
    const r = await fetch(reglages).catch(() => null);
    const d = await r?.json().catch(() => null);
    if (r?.ok) setEtat(d);
    else setErreur(d?.error ?? RESEAU);
  }, [reglages]);

  useEffect(() => {
    let vivant = true;
    fetch(reglages)
      .then(async (r) => ({ ok: r.ok, d: await r.json() }))
      .then(({ ok, d }) => {
        if (!vivant) return;
        if (ok) setEtat(d);
        else setErreur(d.error);
      })
      .catch(() => vivant && setErreur(RESEAU));
    return () => {
      vivant = false;
    };
  }, [reglages]);

  /** Envoie, et dit ce qui s'est passé. Renvoie la réponse, ou `null` en échec. */
  async function envoyer(quoi: string, url: string, method: string, corps: object) {
    setErreur(null);
    setInfo(null);
    setOccupe(quoi);
    try {
      const r = await fetch(url, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(corps),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErreur(d.error ?? "Le changement n'a pas été enregistré.");
        return null;
      }
      await relire();
      onChange();
      return d;
    } catch {
      setErreur(RESEAU);
      return null;
    } finally {
      setOccupe(null);
    }
  }

  const ecrireFaq = (id: string | null, question: string, reponse: string) =>
    envoyer(id ?? "ajout", "/api/assistant/faq", "POST", { ficheId: profileId, id, question, reponse });
  const retirerFaq = (id: string) =>
    envoyer(id, "/api/assistant/faq", "DELETE", { ficheId: profileId, id });

  async function copier(texte: string, message: string) {
    try {
      await navigator.clipboard.writeText(texte);
      setErreur(null);
      setInfo(message);
    } catch {
      setErreur("La copie n'est pas permise par ce navigateur. Sélectionnez le texte à la main.");
    }
  }

  if (!etat) {
    return (
      <section className="view" aria-label="Assistant">
        <div className="section-label">Votre assistant</div>
        <div className="card">
          <p className="as-aide" role="status">
            {erreur ?? "Chargement…"}
          </p>
        </div>
      </section>
    );
  }

  const ouvertes = etat.faq.filter((f) => !f.reponse);
  const connues = etat.faq.filter((f) => f.reponse);
  const deja = new Set(etat.faq.map((f) => f.question.toLowerCase()));
  const idees = faqParDefaut(metier)
    .map((f) => f.question)
    .filter((q) => !deja.has(q.toLowerCase()))
    .slice(0, 5);

  return (
    <section className="view" aria-label="Assistant">
      <Bandeau
        icone={<ChatIcon />}
        titre="Votre assistant virtuel"
        texte="Il répond à vos clients jour et nuit, avec ce que vous lui apprenez."
      />
      <div className="card">
        <div className="settings-row">
          <div>
            <div className="row-title">{etat.isActive ? "Il répond à vos clients" : "Il est éteint"}</div>
            <p className="as-aide">
              {etat.isActive
                ? etat.messagesAujourdhui === 0
                  ? "Aucune question aujourd'hui."
                  : `${etat.messagesAujourdhui} question${etat.messagesAujourdhui > 1 ? "s" : ""} aujourd'hui.`
                : "Apprenez-lui votre entreprise plus bas, puis allumez-le."}
            </p>
          </div>
          <label className="toggle">
            <input
              type="checkbox"
              aria-label="Assistant allumé"
              checked={etat.isActive}
              disabled={occupe === "actif"}
              onChange={(e) =>
                void envoyer("actif", reglages, "PATCH", { isActive: e.target.checked })
              }
            />
            <span className="track" />
          </label>
        </div>
        {etat.isActive && (
          <div className="as-boutons">
            <a className="btn" href={etat.lien} target="_blank" rel="noopener">
              L&apos;essayer
            </a>
            <button
              type="button"
              className="btn secondary"
              onClick={() => void copier(etat.lien, "Lien copié. Partagez-le sur WhatsApp ou votre fiche Google.")}
            >
              Copier son lien
            </button>
          </div>
        )}
        {info && (
          <p className="da-succes" role="status">
            {info}
          </p>
        )}
        {erreur && (
          <p className="ob-erreur" role="alert">
            {erreur}
          </p>
        )}
      </div>

      {ouvertes.length > 0 && (
        <>
          <div className="section-label">Il n&apos;a pas su répondre ({ouvertes.length})</div>
          <div className="card">
            <p className="as-aide">
              Vos clients ont posé ces questions. Répondez une fois, il s&apos;en souviendra.
            </p>
            {ouvertes.map((f) => (
              <form
                key={f.id}
                className="as-question"
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = new FormData(e.currentTarget);
                  void ecrireFaq(f.id, f.question, String(v.get("reponse") ?? ""));
                }}
              >
                <label className="field-label" htmlFor={`r-${f.id}`}>
                  {f.question}
                  {f.fois > 1 && ` (posée ${f.fois} fois)`}
                </label>
                <textarea
                  id={`r-${f.id}`}
                  name="reponse"
                  className="field-control as-reponse"
                  required
                  maxLength={1000}
                  rows={2}
                  placeholder="Votre réponse"
                />
                <div className="as-boutons">
                  <button type="submit" className="btn" disabled={occupe === f.id}>
                    Retenir ma réponse
                  </button>
                  <button
                    type="button"
                    className="btn secondary"
                    disabled={occupe === f.id}
                    onClick={() => void retirerFaq(f.id)}
                  >
                    Ignorer
                  </button>
                </div>
              </form>
            ))}
          </div>
        </>
      )}

      <div className="section-label">Ce qu&apos;il sait de vous</div>
      <div className="card">
        <form
          className="da-form"
          onSubmit={(e) => {
            e.preventDefault();
            const url = String(new FormData(e.currentTarget).get("url") ?? "");
            void envoyer("site", "/api/assistant/site", "POST", { ficheId: profileId, url }).then((d) => {
              if (!d) return;
              if (d.peuDeTexte) {
                setErreur(
                  "Votre site montre très peu de texte à notre lecteur. Écrivez l'essentiel dans les cases ci-dessous.",
                );
              } else setInfo("Votre site est lu. L'assistant peut répondre avec ce qu'il contient.");
            });
          }}
        >
          <label className="field-label" htmlFor="as-site">
            Votre site
          </label>
          <div className="motcle-ligne">
            <input
              id="as-site"
              name="url"
              className="field-control"
              required
              maxLength={300}
              inputMode="url"
              autoCapitalize="none"
              defaultValue={etat.site?.url ?? ""}
              placeholder="www.mon-entreprise.ch"
            />
            <button type="submit" className="btn" disabled={occupe === "site"}>
              {occupe === "site" ? "Lecture…" : etat.site ? "Relire" : "Lire"}
            </button>
          </div>
          <p className="as-aide">
            {etat.site
              ? `${etat.site.pages} page${etat.site.pages > 1 ? "s" : ""} lue${etat.site.pages > 1 ? "s" : ""} le ${new Date(etat.site.luLe).toLocaleDateString("fr-CH", { day: "numeric", month: "long" })}. Vous changez votre site ? Relisez-le ici.`
              : "Il lit vos pages et répond avec. Pas de site ? Passez à la suite."}
          </p>
        </form>

        <form
          className="da-form as-bloc"
          onSubmit={(e) => {
            e.preventDefault();
            const faqContext = String(new FormData(e.currentTarget).get("infos") ?? "").trim();
            void envoyer("infos", reglages, "PATCH", { faqContext: faqContext || null }).then(
              (d) => d && setInfo("C'est retenu."),
            );
          }}
        >
          <label className="field-label" htmlFor="as-infos">
            Horaires, adresse, zone, moyens de paiement
          </label>
          <textarea
            id="as-infos"
            name="infos"
            className="field-control as-reponse"
            rows={4}
            maxLength={4000}
            defaultValue={etat.faqContext ?? ""}
            placeholder={"Lundi à vendredi, 8 h à 18 h.\nSion, Sierre et environs.\nCarte et TWINT acceptés."}
          />
          <button type="submit" className="btn" disabled={occupe === "infos"}>
            Enregistrer
          </button>
        </form>
      </div>

      <div className="section-label">Questions fréquentes ({connues.length})</div>
      <div className="card">
        {connues.map((f) => (
          <details key={f.id} className="as-connue">
            <summary>{f.question}</summary>
            <form
              className="da-form"
              onSubmit={(e) => {
                e.preventDefault();
                const v = new FormData(e.currentTarget);
                void ecrireFaq(f.id, String(v.get("question") ?? ""), String(v.get("reponse") ?? ""));
              }}
            >
              <label className="field-label" htmlFor={`q-${f.id}`}>
                Question
              </label>
              <input id={`q-${f.id}`} name="question" className="field-control" required maxLength={200} defaultValue={f.question} />
              <label className="field-label" htmlFor={`c-${f.id}`}>
                Réponse
              </label>
              <textarea
                id={`c-${f.id}`}
                name="reponse"
                className="field-control as-reponse"
                required
                maxLength={1000}
                rows={3}
                defaultValue={f.reponse ?? ""}
              />
              <div className="as-boutons">
                <button type="submit" className="btn" disabled={occupe === f.id}>
                  Enregistrer
                </button>
                <button
                  type="button"
                  className="btn secondary"
                  disabled={occupe === f.id}
                  onClick={() => {
                    if (window.confirm(`Retirer « ${f.question} » ?`)) void retirerFaq(f.id);
                  }}
                >
                  Retirer
                </button>
              </div>
            </form>
          </details>
        ))}

        <form
          className="da-form as-bloc"
          onSubmit={(e) => {
            e.preventDefault();
            void ecrireFaq(null, ajout.question, ajout.reponse).then(
              (d) => d && setAjout({ question: "", reponse: "" }),
            );
          }}
        >
          <label className="field-label" htmlFor="as-question">
            Ajouter une question
          </label>
          {idees.length > 0 && (
            <div className="as-idees" role="group" aria-label="Questions courantes de votre métier">
              {idees.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="pill"
                  onClick={() => {
                    setAjout((a) => ({ ...a, question: q }));
                    document.getElementById("as-rep")?.focus();
                  }}
                >
                  {q}
                </button>
              ))}
            </div>
          )}
          <input
            id="as-question"
            className="field-control"
            required
            maxLength={200}
            value={ajout.question}
            onChange={(e) => setAjout((a) => ({ ...a, question: e.target.value }))}
            placeholder="Livrez-vous à domicile ?"
          />
          <label className="field-label" htmlFor="as-rep">
            Votre réponse
          </label>
          <textarea
            id="as-rep"
            className="field-control as-reponse"
            required
            maxLength={1000}
            rows={3}
            value={ajout.reponse}
            onChange={(e) => setAjout((a) => ({ ...a, reponse: e.target.value }))}
          />
          <button type="submit" className="btn" disabled={occupe === "ajout"}>
            Ajouter
          </button>
        </form>
      </div>

      {etat.isActive && (
        <>
          <div className="section-label">Le poser sur votre site</div>
          <div className="card">
            <p className="as-aide">
              Donnez cette ligne à la personne qui gère votre site. Elle la colle une fois, avant la
              fin de la page.
              {!etat.site && " Faites d'abord lire votre site plus haut : c'est ce qui autorise l'assistant à s'y afficher."}
            </p>
            <code className="as-code">{etat.script}</code>
            <button
              type="button"
              className="btn secondary"
              onClick={() => void copier(etat.script, "Ligne copiée.")}
            >
              Copier la ligne
            </button>
          </div>
        </>
      )}
    </section>
  );
}
