import type { EtapePreparation } from "@/lib/ficheInfos";

export type Preparation = { etape: EtapePreparation; lien: string } | null;

const TEXTES: Record<EtapePreparation, { titre: string; texte: string; bouton?: string }> = {
  infos: {
    titre: "À vous de répondre",
    texte: "Quelques questions : adresse, horaires, services. Cinq minutes suffisent.",
    bouton: "Répondre",
  },
  en_cours: {
    titre: "Nous préparons votre fiche",
    texte: "Nous vous écrivons dès qu'elle est en ligne.",
    bouton: "Corriger",
  },
  prete: { titre: "Votre fiche est en ligne", texte: "Vous en restez propriétaire." },
};

/** Où en est la fiche Google que nous préparons. Avant le premier mois payé : ce qui va se passer. */
export default function EtatPreparation({ preparation }: { preparation: Preparation }) {
  const t = preparation
    ? TEXTES[preparation.etape]
    : {
        titre: "Création ou mise à jour",
        texte:
          "Elle démarre toute seule dès votre premier mois payé : vous répondez à quelques questions, nous faisons le reste. Vous restez propriétaire.",
      };
  return (
    <div className="settings-row">
      <div>
        <div className="row-title">{t.titre}</div>
        <div className="row-sub">{t.texte}</div>
      </div>
      {preparation && "bouton" in t && t.bouton && (
        <a className="btn secondary" href={preparation.lien}>
          {t.bouton}
        </a>
      )}
    </div>
  );
}
