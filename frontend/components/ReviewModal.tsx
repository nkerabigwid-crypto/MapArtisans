"use client";

import { useState } from "react";
import { Drawer } from "@base-ui/react/drawer";
import type { Review } from "@/lib/data";

interface ReviewModalProps {
  /** null quand aucune feuille n'est ouverte — le composant reste monté pour l'animation de sortie. */
  review: Review | null;
  onClose: () => void;
  /** `null` si tout va bien, sinon le message à montrer. */
  onDecision: (
    reviewId: string,
    action: "accord" | "refus" | "publiee",
    texte: string,
  ) => Promise<string | null>;
  /** Écrit la réponse d'un avis qui n'en a pas encore. */
  onEcrire: (reviewId: string) => Promise<{ reponse: string } | { erreur: string }>;
  /** Nous publions pour lui. Sinon il colle la réponse lui-même. */
  geres: boolean;
  /** Recherche Google de sa fiche, où il colle la réponse. */
  lienFiche: string;
}

/**
 * Feuille de réponse à un avis.
 *
 * Bâtie sur Drawer de Base UI, qui apporte ce que la version maison n'avait pas :
 * piège à focus, fermeture par Échap, verrou de scroll, et fermeture au
 * glissement vers le bas — le geste attendu d'une feuille bas-d'écran sur mobile.
 *
 * VirtualKeyboardProvider garde le champ visible quand le clavier logiciel
 * s'ouvre : sans lui, le clavier recouvre le textarea sur un téléphone.
 */
export default function ReviewModal({
  review,
  onClose,
  onDecision,
  onEcrire,
  geres,
  lienFiche,
}: ReviewModalProps) {
  // `review` repasse à null dès la fermeture, mais la feuille doit rester
  // lisible le temps de glisser hors de l'écran : on conserve donc le dernier
  // avis affiché. Ajuster un état pendant le rendu est le motif React prévu
  // pour ce cas — pas besoin d'effet.
  const [shown, setShown] = useState(review);
  const [draft, setDraft] = useState(review?.ai_reply_draft ?? "");

  const [copie, setCopie] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  if (review && review !== shown) {
    // Même avis, données rafraîchies : le texte en cours de frappe est gardé.
    if (review.id !== shown?.id) {
      setDraft(review.reply_text ?? review.ai_reply_draft);
      setCopie(false);
      setErreur(null);
    }
    setShown(review);
  }

  // Avant la toute première ouverture il n'y a rien à afficher ni à animer.
  // Sortir ici évite surtout de passer `triggerId={null}` : Base UI lit un id
  // nul comme « non contrôlé », et basculer ensuite vers une chaîne déclenche
  // l'avertissement React sur le passage non-contrôlé → contrôlé.
  if (!shown) return null;
  const ouvert = shown.status === "needs_review" || shown.status === "no_reply";
  // Lu chez Google, jamais répondu : il n'y a encore rien à accepter.
  const aEcrire = ouvert && !shown.ai_reply_draft && !draft;

  async function ecrire() {
    setOccupe(true);
    const r = await onEcrire(shown!.id);
    setOccupe(false);
    setErreur("erreur" in r ? r.erreur : null);
    if ("reponse" in r) setDraft(r.reponse);
  }

  async function decider(action: "accord" | "refus" | "publiee") {
    setOccupe(true);
    setErreur(await onDecision(shown!.id, action, draft));
    setOccupe(false);
  }

  async function copier() {
    try {
      await navigator.clipboard.writeText(draft);
      setCopie(true);
      setErreur(null);
    } catch {
      setErreur("Copie impossible. Sélectionnez le texte et copiez-le.");
    }
  }

  return (
    <Drawer.Root
      open={review !== null}
      // Le drawer est piloté depuis le parent, donc Base UI ignore quel élément
      // l'a ouvert : sans cet id, le focus retombe sur <body> à la fermeture et
      // un utilisateur au clavier perd sa place dans la liste.
      triggerId={`review-trigger-${shown.id}`}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Drawer.VirtualKeyboardProvider>
        <Drawer.Portal>
          <Drawer.Backdrop className="sheet-backdrop" />
          <Drawer.Viewport className="sheet-viewport">
            <Drawer.Popup className="sheet-popup">
              {/* Barre de préhension : signale que la feuille se tire vers le bas. */}
              <span className="sheet-grip" aria-hidden="true" />
              <Drawer.Content className="sheet-content">
                <div>
                  <div className="modal-stars">
                    {"★".repeat(shown.rating)}
                    {"☆".repeat(5 - shown.rating)}
                  </div>
                  <Drawer.Title className="modal-title">{shown.reviewer_name}</Drawer.Title>
                </div>
                <div className="modal-comment">
                  {shown.comment || "Une note, sans texte."}
                </div>
                {ouvert && shown.refusee_google && (
                  <p className="ob-erreur">
                    Google n&apos;a pas accepté cette réponse. Changez le texte, puis renvoyez-la.
                  </p>
                )}
                {!aEcrire && (
                <div>
                  <label className="modal-draft-label" htmlFor="reply-draft">
                    {shown.status === "published" ? "Votre réponse" : "Réponse proposée"}
                  </label>
                  <textarea
                    id="reply-draft"
                    value={draft}
                    readOnly={!ouvert}
                    maxLength={4000}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      setCopie(false);
                    }}
                  />
                </div>
                )}
                {!ouvert && (
                  <p className="as-aide">
                    {shown.status === "approved"
                      ? "Vous avez dit OK. Google la relit avant de l'afficher."
                      : "Cette réponse est en ligne."}
                  </p>
                )}
                {ouvert && copie && (
                  <p className="as-aide" role="status">
                    Copiée. Ouvrez votre fiche, collez-la sous l&apos;avis, puis revenez ici.
                  </p>
                )}
                {erreur && (
                  <p className="ob-erreur" role="alert">
                    {erreur}
                  </p>
                )}
                {aEcrire && (
                  <div className="modal-actions">
                    <button className="btn" disabled={occupe} onClick={() => void ecrire()}>
                      {occupe ? "La réponse s'écrit…" : "Écrire la réponse"}
                    </button>
                  </div>
                )}
                {ouvert && !aEcrire && (
                  <div className="modal-actions">
                    {copie ? (
                      <>
                        <a className="btn secondary" href={lienFiche} target="_blank" rel="noopener">
                          Ouvrir ma fiche
                        </a>
                        <button className="btn" disabled={occupe} onClick={() => void decider("publiee")}>
                          Je l&apos;ai publiée
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          className="btn secondary"
                          disabled={occupe || shown.status === "no_reply"}
                          onClick={() => void decider("refus")}
                        >
                          Ne pas répondre
                        </button>
                        {geres ? (
                          <button className="btn" disabled={occupe} onClick={() => void decider("accord")}>
                            OK, publiez-la
                          </button>
                        ) : (
                          <button className="btn" onClick={() => void copier()}>
                            Copier la réponse
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </Drawer.Content>
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.VirtualKeyboardProvider>
    </Drawer.Root>
  );
}
