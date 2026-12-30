import type { Metadata } from "next";
import AccordAvis from "@/components/AccordAvis";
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
      <main className="legal">
        <h1 className="legal-h1">Ce lien n&apos;est plus valable</h1>
        <p>Répondez à l&apos;e-mail reçu : une personne vous lira.</p>
      </main>
    );
  }
  return (
    <main className="legal">
      <h1 className="legal-h1">Un avis pour {fiche.businessName}</h1>
      <div className="modal-comment">
        <div className="modal-stars" role="img" aria-label={`${avis.rating} étoiles sur 5`}>
          {"★".repeat(avis.rating)}
          {"☆".repeat(5 - avis.rating)}
        </div>
        <strong>{avis.reviewerName ?? "Client Google"}</strong>
        <br />
        {avis.comment ?? "Une note, sans texte."}
      </div>
      <AccordAvis jeton={jeton} reponse={avis.aiReplyDraft ?? ""} etape={etapeAvis(avis)} />
    </main>
  );
}
