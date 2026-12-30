import type { NextRequest } from "next/server";
import { getRepo, type Repo } from "@/lib/server/repo";
import { sessionCookie, verifySession } from "@/lib/server/session";

/**
 * Le dépôt si la requête vient d'un administrateur, `null` sinon.
 *
 * L'appelant répond alors 404 et non 403, comme la console : pour les autres,
 * ces routes n'existent pas. Le rôle est relu en base à chaque requête.
 */
export async function repoAdmin(request: NextRequest): Promise<Repo | null> {
  const session = await verifySession(request.cookies.get(sessionCookie.name)?.value);
  if (!session) return null;
  const repo = getRepo();
  return (await repo.findUserById(session.uid))?.role === "admin" ? repo : null;
}
