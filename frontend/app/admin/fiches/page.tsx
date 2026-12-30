import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import FichesAdmin from "@/components/FichesAdmin";
import { PLANS } from "@/lib/data";
import { accesAutorise } from "@/lib/server/essai";
import { etapePreparation } from "@/lib/server/fiche/preparation";
import { getRepo } from "@/lib/server/repo";
import { sessionCookie, verifySession } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Fiches à préparer", robots: { index: false, follow: false } };

/**
 * Les fiches Google à créer ou mettre à jour, une par client qui a payé.
 *
 * Les informations affichées sont celles que le client destine à sa fiche
 * publique. Son adresse e-mail n'en fait pas partie : elle est dans le message
 * que nous recevons, pas ici.
 */
export default async function Page() {
  const session = await verifySession((await cookies()).get(sessionCookie.name)?.value);
  if (!session) redirect("/connexion");
  const repo = getRepo();
  if ((await repo.findUserById(session.uid))?.role !== "admin") notFound();

  const fiches = await repo.listerPreparationsFiche();
  return (
    <main className="admin">
      <h1 className="admin-titre">Fiches à préparer</h1>
      <p className="admin-sous-titre">Une ligne arrive ici à chaque premier mois payé.</p>
      <FichesAdmin
        fiches={fiches.map((p) => ({
          id: p.companyId,
          nom: p.companyName,
          palier: PLANS.find((x) => x.id === p.planId)?.name ?? p.planId,
          etape: etapePreparation(p),
          arretee: !accesAutorise(p).ok,
          infos: p.infos,
          depuis: (p.preteLe ?? p.infosLe ?? p.demandeeLe).toISOString(),
        }))}
      />
    </main>
  );
}
