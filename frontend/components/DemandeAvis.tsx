"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface Resultat {
  prevus: { nom: string | null; numero: string; prevueLe: string }[];
  refuses: { ligne: string; message: string }[];
}

/** « aujourd'hui vers 16:30 », « lundi vers 09:00 ». */
export function quandEnvoi(iso: string): string {
  const d = new Date(iso);
  const fuseau = { timeZone: "Europe/Zurich" } as const;
  const cle = (x: Date) => x.toLocaleDateString("fr-CH", fuseau);
  const heure = d.toLocaleTimeString("fr-CH", { hour: "2-digit", minute: "2-digit", ...fuseau });
  const jour =
    cle(d) === cle(new Date())
      ? "aujourd'hui"
      : d.toLocaleDateString("fr-CH", { weekday: "long", ...fuseau });
  return `${jour} vers ${heure}`;
}

/**
 * Les clients qu'on vient de servir. La demande d'avis part toute seule.
 *
 * Une zone de texte, un client par ligne : l'artisan qui rentre le soir écrit sa
 * journée d'un coup au lieu de remplir six fois le même champ.
 *
 * CE QUE CE FORMULAIRE NE DEMANDE PAS
 *
 * Ni note, ni « le client était-il satisfait ? ». Google interdit de solliciter
 * sélectivement les avis positifs, et le seul moyen de ne pas le faire est de ne
 * jamais offrir le choix.
 */
export default function DemandeAvis({ profileId }: { profileId: string }) {
  const router = useRouter();
  const [texte, setTexte] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [resultat, setResultat] = useState<Resultat | null>(null);

  async function envoyer(e: React.FormEvent) {
    e.preventDefault();
    setErreur(null);
    setResultat(null);
    setOccupe(true);
    try {
      const r = await fetch("/api/avis/clients", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ profileId, texte }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErreur(d.error ?? "L'enregistrement a échoué.");
        return;
      }
      const recu = d as Resultat;
      setResultat(recu);
      // Seules les lignes refusées restent : l'artisan corrige celles-là, et ne
      // renvoie pas les autres par mégarde.
      setTexte(recu.refuses.map((x) => x.ligne).join("\n"));
      router.refresh();
    } catch {
      setErreur("Connexion impossible. Vérifiez votre réseau.");
    } finally {
      setOccupe(false);
    }
  }

  return (
    <div className="card demande-avis">
      <div className="da-titre">Qui avez-vous servi ?</div>
      <p className="da-lede">
        Écrivez vos clients du jour. Chacun reçoit la demande d&apos;avis par SMS deux heures plus
        tard, entre 9 h et 19 h, jamais le dimanche.
      </p>

      <form onSubmit={envoyer} className="da-form">
        <label className="field-label" htmlFor="da-clients">
          Un client par ligne : nom et mobile
        </label>
        <textarea
          id="da-clients"
          className="field-control da-clients"
          rows={4}
          required
          autoComplete="off"
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
          placeholder={"Marie Dupont 079 123 45 67\nPierre Favre 078 234 56 78"}
          disabled={occupe}
        />
        {erreur && (
          <p className="ob-erreur" role="alert">
            {erreur}
          </p>
        )}
        <button type="submit" className="btn" disabled={occupe || !texte.trim()}>
          {occupe ? "Enregistrement…" : "Demander leur avis"}
        </button>
      </form>

      {resultat && (
        <div role="status">
          {resultat.prevus.length > 0 && (
            <p className="da-succes">
              {resultat.prevus.length === 1
                ? `1 demande partira ${quandEnvoi(resultat.prevus[0].prevueLe)}.`
                : `${resultat.prevus.length} demandes partiront ${quandEnvoi(resultat.prevus[0].prevueLe)}.`}{" "}
              Vous n&apos;avez plus rien à faire.
            </p>
          )}
          {resultat.refuses.map((x, i) => (
            <p key={i} className="ob-erreur">
              {x.ligne} : {x.message}
            </p>
          ))}
        </div>
      )}

      {/* Cette phrase n'est pas de la décoration : elle rappelle la règle à
          l'artisan au moment exact où il pourrait être tenté d'y déroger. */}
      <p className="da-regle">
        Écrivez <strong>tous</strong> vos clients, sans exception. Choisir qui reçoit la demande
        selon sa satisfaction expose votre fiche à une suppression par Google.
      </p>
    </div>
  );
}
