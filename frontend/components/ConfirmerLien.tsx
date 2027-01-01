"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Bandeau from "./Bandeau";
import { LockIcon } from "./icons";

/**
 * Bouton qui consomme le lien de connexion.
 *
 * Un seul geste demandé à l'artisan, et il remplace le mot de passe qu'on lui
 * a promis de ne pas lui faire retenir.
 */
export default function ConfirmerLien({ token }: { token: string }) {
  const router = useRouter();
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function connecter() {
    setEnCours(true);
    setErreur(null);
    try {
      const r = await fetch("/api/auth/lien", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (!r.ok) {
        const d = (await r.json().catch(() => ({}))) as { error?: string };
        setErreur(d.error ?? "La connexion a échoué. Demandez un nouveau lien.");
        setEnCours(false);
        return;
      }
      /*
       * `refresh()` avant `push()` : le cookie vient d'être posé, et sans lui
       * le cache de navigation servirait la version « non connectée » du
       * tableau de bord, qui redirige aussitôt vers la page de connexion.
       */
      router.refresh();
      router.push("/tableau-de-bord");
    } catch {
      setErreur("Connexion impossible. Vérifiez votre réseau et réessayez.");
      setEnCours(false);
    }
  }

  return (
    <main className="stop">
      <Bandeau
        page
        icone={<LockIcon />}
        titre="Connexion à MapArtisans"
        texte={erreur ?? "Un dernier geste, et vous y êtes. Ce lien ne sert qu'une fois."}
      >
        {erreur ? (
          <Link href="/connexion" className="btn pb-bouton">
            Aller à la page de connexion
          </Link>
        ) : (
          <button className="btn pb-bouton" onClick={connecter} disabled={enCours}>
            {enCours ? "Connexion…" : "Me connecter"}
          </button>
        )}
      </Bandeau>
    </main>
  );
}
