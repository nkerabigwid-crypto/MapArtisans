// PAS de `import "server-only"` : même raison que queue/connection.ts.
import { getRedisConnection } from "@/lib/server/queue/connection";

type RedisCompteur = Pick<ReturnType<typeof getRedisConnection>, "incr" | "expire">;

/**
 * Compte un usage du jour et dit s'il est encore permis.
 *
 * Pour ce qui appelle un service facturé sans passer par un abonnement : une
 * recherche de fiche, une question posée à l'IA.
 */
export async function permisAujourdhui(
  cle: string,
  maximum: number,
  redis: RedisCompteur = getRedisConnection(),
): Promise<boolean> {
  const complete = `quota:${cle}:${new Date().toISOString().slice(0, 10)}`;
  const n = await redis.incr(complete);
  if (n === 1) await redis.expire(complete, 86_400);
  return n <= maximum;
}
