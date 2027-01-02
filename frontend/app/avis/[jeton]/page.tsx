import type { Metadata } from "next";
import AccordAvis from "@/components/AccordAvis";
import Bandeau from "@/components/Bandeau";
import PageClient from "@/components/PageClient";
import { StarIcon } from "@/components/icons";
import { lireJetonAvis } from "@/lib/server/avis/jeton";
import { getRepo } from "@/lib/server/repo";
import { etapeAvis } from "@/lib/server/reviewPolicy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Votre réponse à un avis",
  robots: { index: false, follow: false },
};

/** Le client arrive de son e-mail : il lit l'avis et la réponse, et décide. */
export default async function PageAccord({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params;
  const id = lireJetonAvis(jeton);
  const repo = getRepo();
  const avis = id ? await repo.getReviewById(id) : null;
  const fiche = avis ? await repo.getProfileById(avis.googleProfileId) : null;

  if (!avis || !fiche) {
    return (
      <PageClient>
        <Bandeau
          page
          icone={<StarIcon />}
          titre="Ce lien n'est plus valable"
          texte="Répondez à l'e-mail reçu&nbsp;: une personne vous lira."
        />
      </PageClient>
    );
  }
  if (avis.disparuLe) {
    return (
      <PageClient>
        <Bandeau
          page
          icone={<StarIcon />}
          titre="Cet avis n'est plus sur Google"
          texte="Il n'y a plus rien à répondre."
        />
      </PageClient>
    );
  }
  const auteur = avis.reviewerName ?? "Client Google";
  return (
    <PageClient>
      <Bandeau
        page
        icone={<StarIcon />}
        titre={`Un avis pour ${fiche.businessName}`}
        texte="Lisez notre réponse, changez-la si vous voulez, puis dites OK."
      />
      <div className="card">
        <div className="pb-auteur">
          <span className="pb-pastille" aria-hidden="true">
            {auteur.trim().charAt(0).toUpperCase()}
          </span>
          <div>
            <strong className="avis-nom">{auteur}</strong>
            <div className="admin-etoiles" role="img" aria-label={`${avis.rating} étoiles sur 5`}>
              {"★".repeat(avis.rating)}
              {"☆".repeat(5 - avis.rating)}
            </div>
          </div>
        </div>
        <p className="pb-message">{avis.comment ?? "Une note, sans texte."}</p>
      </div>
      <AccordAvis jeton={jeton} reponse={avis.aiReplyDraft ?? ""} etape={etapeAvis(avis)} />
    </PageClient>
  );
}
