"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CHAMPS_FICHE, type EtapePreparation, type InfosFiche } from "@/lib/ficheInfos";

interface Fiche {
  id: string;
  nom: string;
  palier: string;
  etape: EtapePreparation;
  infos: InfosFiche | null;
  /** Il ne paie plus : aucun travail à la main. */
  arretee: boolean;
  depuis: string;
}

const jour = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-CH", { timeZone: "Europe/Zurich" });

export default function FichesAdmin({ fiches }: { fiches: Fiche[] }) {
  const router = useRouter();
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);

  async function appeler(companyId: string, action: "prete" | "relancer", succes: string) {
    setOccupe(true);
    setMessage(null);
    const r = await fetch("/api/admin/fiches", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ companyId, action }),
    }).catch(() => null);
    const d = (await r?.json().catch(() => null)) as { error?: string; envoye?: boolean } | null;
    setOccupe(false);
    if (!r?.ok) return setMessage({ ok: false, texte: d?.error ?? "Pas de connexion." });
    setMessage(
      d?.envoye
        ? { ok: true, texte: succes }
        : { ok: false, texte: "L'e-mail au client n'est pas parti. Écrivez-lui directement." },
    );
    router.refresh();
  }

  const copier = (texte: string) =>
    void navigator.clipboard.writeText(texte).then(
      () => setMessage({ ok: true, texte: "Copié." }),
      () => setMessage({ ok: false, texte: "Copie impossible, sélectionnez le texte." }),
    );

  const de = (etape: EtapePreparation) => fiches.filter((f) => f.etape === etape && !f.arretee);
  const arretees = fiches.filter((f) => f.arretee);
  const enLigne = (f: Fiche) => (
    <button
      className="btn"
      disabled={occupe}
      onClick={() => void appeler(f.id, "prete", "Le client est prévenu : sa fiche est en ligne.")}
    >
      La fiche est en ligne
    </button>
  );
  const qui = (f: Fiche, detail: string) => (
    <div className="admin-qui">
      <span className="pb-pastille" aria-hidden="true">
        {f.nom.trim().charAt(0).toUpperCase()}
      </span>
      <div>
        <h3>{f.nom}</h3>
        <p>{detail}</p>
      </div>
    </div>
  );
  const titre = (texte: string, n: number) => (
    <h2 className="admin-section">
      {texte} <span className="admin-compte">{n}</span>
    </h2>
  );

  return (
    <>
      {message && (
        <p className={message.ok ? "da-succes" : "ob-erreur"} role={message.ok ? "status" : "alert"}>
          {message.texte}
        </p>
      )}

      <section className="admin-bloc">
        {titre("À faire maintenant", de("en_cours").length)}
        {de("en_cours").length === 0 && <p className="admin-vide">Rien à préparer.</p>}
        {de("en_cours").map((f) => (
          <div key={f.id} className="card avis-carte">
            {qui(f, `${f.palier}, réponses du ${jour(f.depuis)}`)}
            <p className="pb-message">
              {f.infos?.dejaFiche ? "Fiche existante, à mettre à jour." : "Pas de fiche, à créer."}
            </p>
            <dl className="fiche-infos">
              {CHAMPS_FICHE.filter((c) => f.infos?.[c.cle]).map((c) => (
                <div key={c.cle}>
                  <dt>{c.label}</dt>
                  <dd>{f.infos![c.cle]}</dd>
                  <button
                    className="fiche-copier"
                    aria-label={`Copier : ${c.label}`}
                    onClick={() => copier(f.infos![c.cle])}
                  >
                    Copier
                  </button>
                </div>
              ))}
            </dl>
            <div className="as-boutons">
              <a
                className="btn secondary"
                href="https://business.google.com/locations"
                target="_blank"
                rel="noopener"
              >
                Ouvrir Google
              </a>
              {enLigne(f)}
            </div>
          </div>
        ))}
      </section>

      <section className="admin-bloc">
        {titre("Nous attendons les réponses du client", de("infos").length)}
        {de("infos").length === 0 && <p className="admin-vide">Personne à attendre.</p>}
        {de("infos").map((f) => (
          <div key={f.id} className="card avis-carte">
            {qui(f, `${f.palier}, a payé le ${jour(f.depuis)}`)}
            <div className="as-boutons">
              <button
                className="btn secondary"
                disabled={occupe}
                onClick={() => void appeler(f.id, "relancer", "Rappel envoyé.")}
              >
                Envoyer un rappel
              </button>
              {enLigne(f)}
            </div>
          </div>
        ))}
      </section>

      <section className="admin-bloc">
        {titre("En ligne", de("prete").length)}
        {de("prete").length === 0 ? (
          <p className="admin-vide">Aucune pour l&apos;instant.</p>
        ) : (
          <div className="card">
            {de("prete").map((f) => (
              <div key={f.id} className="admin-ligne">
                <span className="admin-label">{f.nom}</span>
                <span className="admin-valeur">{jour(f.depuis)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {arretees.length > 0 && (
        <section className="admin-bloc">
          {titre("Arrêtés : ne plus rien faire pour eux", arretees.length)}
          <div className="card">
            {arretees.map((f) => (
              <div key={f.id} className="admin-ligne">
                <span className="admin-label">{f.nom}</span>
                <span className="admin-valeur">ne paie plus</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
