import type { Metadata } from "next";
import Link from "next/link";
import PiedDePage from "@/components/PiedDePage";
import { FAQ_PUBLIQUE, toutesLesQuestions, texteBrut } from "@/lib/faqPublique";
import Bandeau from "@/components/Bandeau";
import EntetePublic from "@/components/EntetePublic";
import { ChatIcon } from "@/components/icons";
import { insecables } from "@/lib/format";

export const metadata: Metadata = {
  title: "Référencement local et Google Maps : vos questions — MapArtisans",
  description:
    "Pourquoi vous n'apparaissez pas dans les résultats locaux, combien d'entreprises Google affiche, ce qui est autorisé pour récolter des avis. Réponses vérifiées, sources officielles.",
  alternates: { canonical: "/questions" },
};

/**
 * Page publique de questions fréquentes.
 *
 * DESTINÉE AUX ARTISANS, PAS À LEURS CLIENTS
 *
 * Ce sont les recherches d'un plombier qui se demande pourquoi il n'apparaît
 * pas — donc de prospects. Chaque réponse est vérifiable, et plusieurs
 * contredisent ce que vend le secteur : le « Top 3 garanti », les avis triés,
 * les publications qui élargiraient le rayon.
 *
 * SUR LE BALISAGE FAQPage
 *
 * Il est présent parce que la page en est réellement une, et qu'il aide à la
 * compréhension du contenu. Mais il ne faut rien en attendre de spectaculaire :
 * depuis 2023, Google réserve l'affichage enrichi des FAQ à un petit nombre de
 * sites institutionnels. Le balisage reste correct et sans risque ; il ne
 * produira simplement pas d'accordéon dans les résultats.
 */
function jsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: toutesLesQuestions().map((q) => ({
      "@type": "Question",
      name: q.question,
      acceptedAnswer: { "@type": "Answer", text: texteBrut(q.reponse) },
    })),
  };
}

export default function QuestionsPage() {
  return (
    <div className="lp">
      <script
        type="application/ld+json"
        // Le contenu est écrit par nous, pas saisi par un tiers ; l'échappement
        // de « < » protège malgré tout la fermeture de la balise.
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd()).replace(/</g, "\\u003c"),
        }}
      />

      <EntetePublic />

      <section className="lp-section qa-tete">
        <Bandeau
          page
          icone={<ChatIcon />}
          titre="Vos questions sur le référencement local et Google&nbsp;Maps"
          texte="Ce que les artisans nous demandent le plus souvent. Chaque réponse se vérifie, même quand elle contredit ce qu'on vous a promis ailleurs."
        />
      </section>

      {FAQ_PUBLIQUE.map((section) => (
        <section key={section.titre} className="lp-section qa-bloc">
          <h2 className="qa-section-titre">{section.titre}</h2>
          <div className="qa-liste">
            {section.questions.map((q) => (
              // `qa-` et non `faq-` : ces derniers appartiennent a l'accordeon
              // en JavaScript du tableau de bord. La page portait leurs noms sans
              // que la feuille de style ne les reconnaisse, et s'affichait donc
              // avec les triangles bruts du navigateur.
              // <details> plutôt qu'un accordéon en JavaScript : le contenu est
              // dans le HTML dès le premier octet, donc lisible par un robot et
              // par quelqu'un dont le réseau a lâché en cours de chargement.
              <details key={q.question} className="qa-item">
                <summary className="qa-q">{insecables(q.question)}</summary>
                <div
                  className="qa-r"
                  dangerouslySetInnerHTML={{ __html: insecables(q.reponse) }}
                />
              </details>
            ))}
          </div>
        </section>
      ))}

      <section className="lp-final">
        <div>
        <h2 className="lp-final-h">Une question qui n&apos;est pas ici&nbsp;?</h2>
        <p className="lp-final-p">
          Essayez Basique quatorze jours, sans carte bancaire. Vous verrez votre position réelle avant de
          décider quoi que ce soit.
        </p>
        <Link href="/onboarding" className="lp-btn btn-blanc">
          Activer mon essai gratuit
        </Link>
        </div>
      </section>

      <PiedDePage />
    </div>
  );
}
