import { prisma } from "@/shared/lib/db.server";

export const NO_STATS_PROBE_TTL_DAYS = 90;

/** Games Steam reported as having no achievement stats within the last 90 days (DB clock). */
export async function findFreshNoStatsProbes(
  userId: string,
  storefrontGameIds: string[]
): Promise<Set<string>> {
  if (storefrontGameIds.length === 0) {
    return new Set();
  }
  const rows = await prisma.$queryRaw<{ storefrontGameId: string }[]>`
    SELECT "storefrontGameId"
    FROM "SteamAchievementProbe"
    WHERE "userId" = ${userId}
      AND "hasStats" = false
      AND "checkedAt" > now() - make_interval(days => ${NO_STATS_PROBE_TTL_DAYS})
      AND "storefrontGameId" = ANY(${storefrontGameIds}::text[])
  `;
  return new Set(rows.map((row) => row.storefrontGameId));
}
