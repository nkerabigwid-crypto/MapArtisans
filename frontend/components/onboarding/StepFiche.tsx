"use client";

import Link from "next/link";
import RechercheFiche from "@/components/RechercheFiche";

/**
 * Dernière étape de l'inscription : la fiche Google.
 *
 * Elle SIMULAIT une connexion Google — un délai, puis « Fiche connectée » —
 * sans rien enregistrer. Le compte existe déjà ici : l'étape peut donc être
 * passée, le tableau de bord la repropose.
 */
export default function StepFiche({
  companyName,
  onRattachee,
}: {
  companyName: string;
  onRattachee: () => void;
}) {
  return (
    <div className="ob-form">
      <h1 className="ob-title">Retrouver votre fiche Google</h1>
      <p className="ob-lede">
        Votre compte est créé. Donnez le nom et la ville de votre entreprise, comme sur Google
        Maps : aucun mot de passe Google n&apos;est demandé.
      </p>
      <RechercheFiche nomInitial={companyName} onRattachee={onRattachee} />
      <p className="vide-note">
        <Link href="/tableau-de-bord">Le faire plus tard</Link>
      </p>
    </div>
  );
}
