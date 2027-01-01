import type { Metadata } from "next";
import Link from "next/link";
import Bandeau from "@/components/Bandeau";
import EntetePublic from "@/components/EntetePublic";
import PiedDePage from "@/components/PiedDePage";
import { SearchIcon } from "@/components/icons";

export const metadata: Metadata = { title: "Page introuvable — MapArtisans" };

/**
 * Sert aussi à qui ouvre l'administration sans y avoir droit : le texte ne dit
 * rien de plus que « cette page n'existe pas ».
 */
export default function PageIntrouvable() {
  return (
    <div className="lp">
      <EntetePublic />
      <main className="stop">
        <Bandeau
          page
          icone={<SearchIcon />}
          titre="Cette page n'existe pas"
          texte="L'adresse a changé, ou elle est mal écrite."
        >
          <Link className="btn pb-bouton" href="/">
            Retour à l&apos;accueil
          </Link>
        </Bandeau>
      </main>
      <PiedDePage />
    </div>
  );
}
