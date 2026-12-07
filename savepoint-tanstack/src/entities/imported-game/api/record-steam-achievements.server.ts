import { prisma } from "@/shared/lib/db.server";

import { STEAM_LAST_PLAYED_FLOOR } from "../model/compute-steam-history";

export type SteamAchievementUnlockInput = { apiName: string; unlockedAt: Date };

/** Idempotent: unlocks below the floor are dropped, duplicates are ignored. */
export async function insertSteamAchievementUnlocks(
  userId: string,
  storefrontGameId: string,
  unlocks: SteamAchievementUnlockInput[]
): Promise<void> {
  const kept = unlocks.filter(
    (unlock) => unlock.unlockedAt >= STEAM_LAST_PLAYED_FLOOR
  );
  if (kept.length === 0) {
    return;
  }
  await prisma.$executeRaw`
    INSERT INTO "SteamAchievementUnlock" ("id", "userId", "storefrontGameId", "apiName", "unlockedAt")
    SELECT gen_random_uuid()::text, ${userId}, ${storefrontGameId}, v."apiName", v."unlockedAt"
    FROM unnest(
      ${kept.map((unlock) => unlock.apiName)}::text[],
      ${kept.map((unlock) => unlock.unlockedAt.toISOString())}::timestamp(3)[]
    ) AS v("apiName", "unlockedAt")
    ON CONFLICT ("userId", "storefrontGameId", "apiName") DO NOTHING
  `;
}

export async function upsertSteamAchievementProbe(
  userId: string,
  storefrontGameId: string,
  hasStats: boolean
): Promise<void> {
  await prisma.$executeRaw`
    INSERT INTO "SteamAchievementProbe" ("id", "userId", "storefrontGameId", "hasStats", "checkedAt")
    VALUES (gen_random_uuid()::text, ${userId}, ${storefrontGameId}, ${hasStats}, now())
    ON CONFLICT ("userId", "storefrontGameId")
    DO UPDATE SET "hasStats" = EXCLUDED."hasStats", "checkedAt" = now()
  `;
}

export async function markAchievementsUnreadable(jobId: string): Promise<void> {
  await prisma.importJob.update({
    where: { id: jobId },
    data: { achievementsReadable: false },
  });
}
