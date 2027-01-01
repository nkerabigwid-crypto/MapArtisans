import { cookies } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import AvisAdmin from "@/components/AvisAdmin";
import Bandeau from "@/components/Bandeau";
import { StarIcon } from "@/components/icons";
import { accesAutorise, type EtatAbonnement } from "@/lib/server/essai";
import { getRepo } from "@/lib/server/repo";
import { sessionCookie, verifySession } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Réponses aux avis", robots: { index: false, follow: false } };

/**
 * Notre poste de travail pour les avis des clients.
 *
 * Google n'ouvre pas encore son accès aux programmes : une personne lit l'avis
 * sur la fiche, le saisit ici, puis colle la réponse sur Google une fois le OK
 * du client reçu. Comme la console, cette page ne montre aucune coordonnée ; le
 * nom et le texte affichés sont ceux d'un avis public.
 */
export default async function Page() {
  const session = await verifySession((await cookies()).get(sessionCookie.name)?.value);
  if (!session) redirect("/connexion");
  const repo = getRepo();
  if ((await repo.findUserById(session.uid))?.role !== "admin") notFound();

  const [actives, suivis] = await Promise.all([
    repo.listerFichesPourVideo(),
    repo.listerAvisSuivis(),
  ]);
  const fiches = await Promise.all(
    actives
      .filter((f) => accesAutorise(f as EtatAbonnement).travailler)
      .map(async (f) => ({
        id: f.googleProfileId,
        nom: f.businessName,
        ville: f.city,
        geree: Boolean((await repo.getProfileById(f.googleProfileId))?.gestionnaireDepuis),
      })),
  );
  const noms = new Map(
    await Promise.all(
      [...new Set(suivis.map((a) => a.googleProfileId))].map(
        async (id) => [id, (await repo.getProfileById(id))?.businessName ?? "?"] as const,
      ),
    ),
  );
  return (
    <main className="admin">
      <Link className="admin-retour" href="/admin">
        ← Administration
      </Link>
      <Bandeau
        page
        icone={<StarIcon />}
        titre="Réponses aux avis"
        texte="Vous lisez l'avis sur Google, nous écrivons la réponse, le client dit OK. Ensuite, vous la publiez."
      />
      <AvisAdmin
        fiches={fiches.sort((a, b) => Number(b.geree) - Number(a.geree) || a.nom.localeCompare(b.nom))}
        // Une réponse acceptée reste à publier à la main : pas pour un impayé.
        avis={suivis.filter((a) => fiches.some((f) => f.id === a.googleProfileId)).map((a) => ({
          id: a.id,
          entreprise: noms.get(a.googleProfileId) ?? "?",
          auteur: a.reviewerName ?? "Client Google",
          note: a.rating,
          texte: a.comment,
          reponse: a.aiReplyDraft ?? "",
          accepte: Boolean(a.accordLe),
          demandeLe: a.demandeLe?.toISOString() ?? null,
        }))}
      />
    </main>
  );
}
