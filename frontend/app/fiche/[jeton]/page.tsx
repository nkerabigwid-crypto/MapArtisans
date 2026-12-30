import type { Metadata } from "next";
import QuestionsFiche from "@/components/QuestionsFiche";
import { lireJetonFiche } from "@/lib/server/avis/jeton";
import { etapePreparation } from "@/lib/server/fiche/preparation";
import { getRepo } from "@/lib/server/repo";
import { resolveTradeOrDefault } from "@/lib/trades";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Votre fiche Google",
  robots: { index: false, follow: false },
};

/** Le client arrive de son e-mail : il répond, nous préparons sa fiche. */
export default async function PageFiche({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params;
  const id = lireJetonFiche(jeton);
  const repo = getRepo();
  const p = id ? await repo.getPreparationFiche(id) : null;

  if (!p || p.preteLe) {
    return (
      <main className="legal">
        <h1 className="legal-h1">
          {p ? "Votre fiche Google est en ligne" : "Ce lien n'est plus valable"}
        </h1>
        <p>
          {p ? "Une information a changé ? " : ""}Répondez à l&apos;e-mail reçu : une personne vous
          lira.
        </p>
      </main>
    );
  }
  const entreprise = await repo.findCompanyForUser(p.userId);
  return (
    <main className="legal">
      <h1 className="legal-h1">La fiche Google de {p.companyName}</h1>
      <p>Ces informations seront visibles sur Google. Vous restez propriétaire de la fiche.</p>
      <QuestionsFiche
        jeton={jeton}
        depart={
          p.infos ?? {
            nom: p.companyName,
            activite: entreprise?.tradeType ? resolveTradeOrDefault(entreprise.tradeType).label : "",
          }
        }
        envoye={etapePreparation(p) === "en_cours"}
        // Montrée au seul détenteur du lien signé, jamais sur le site public.
        emailGestion={process.env.GOOGLE_GESTION_EMAIL?.trim() || null}
      />
    </main>
  );
}
