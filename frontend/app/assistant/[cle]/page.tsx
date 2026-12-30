import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { assistantOuvert } from "@/lib/server/assistant/contexte";
import { getRepo } from "@/lib/server/repo";

export const dynamic = "force-dynamic";

/**
 * L'assistant sur sa propre page.
 *
 * Beaucoup de commerces n'ont pas de site, ou pas la main dessus. Ce lien se
 * partage tel quel : sur la fiche Google, dans WhatsApp, en QR code.
 *
 * Hors des moteurs de recherche : c'est la page d'un client, pas la nôtre.
 */
interface Props {
  params: Promise<{ cle: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const ouvert = await assistantOuvert(getRepo(), (await params).cle);
  return {
    title: ouvert ? `Une question à ${ouvert.fiche.businessName} ?` : "Assistant indisponible",
    robots: { index: false, follow: false },
  };
}

export default async function PageAssistant({ params }: Props) {
  const { cle } = await params;
  const ouvert = await assistantOuvert(getRepo(), cle);
  if (!ouvert) notFound();
  return (
    <main className="assistant-page">
      <h1 className="sr-only">Assistant virtuel de {ouvert.fiche.businessName}</h1>
      <div id="assistant-mapartisans" className="assistant-hote" />
      <script src="/assistant.js" data-cle={cle} data-mode="page" async />
    </main>
  );
}
