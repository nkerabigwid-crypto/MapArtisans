"use client";

import Link from "next/link";
import Bandeau from "@/components/Bandeau";
import RechercheFiche from "@/components/RechercheFiche";
import { SearchIcon } from "@/components/icons";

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
    <>
      <Bandeau
        page
        icone={<SearchIcon />}
        titre="Retrouver votre fiche Google"
        texte="Votre compte est créé. Donnez le nom et la ville, comme sur Google&nbsp;Maps. Aucun mot de passe Google n'est demandé."
      />
      <RechercheFiche nomInitial={companyName} onRattachee={onRattachee} />
      <Link className="btn secondary" href="/tableau-de-bord">
        Le faire plus tard
      </Link>
    </>
  );
}
