import {
  insertSteamAchievementUnlocks,
  markAchievementsUnreadable,
  upsertSteamAchievementProbe,
} from "@/entities/imported-game/api/record-steam-achievements.server";
import { fetchPlayerAchievements } from "@/shared/api/steam/achievements-fetch";
import { SteamProfilePrivateError } from "@/shared/api/steam/errors";
import { createLogger } from "@/shared/lib";
import { prisma } from "@/shared/lib/db.server";
import { createPacer } from "@/shared/lib/pacer";

import type { AchievementsMessage } from "../model/messages";

const logger = createLogger({ service: "storefront-sync-achievements" });

const STEAM_ACHIEVEMENTS_CALLS_PER_SECOND_ACROSS_INSTANCES = 5;
const ACHIEVEMENTS_LAMBDA_MAXIMUM_CONCURRENCY = 2;
const steamPacer = createPacer({
  minIntervalMs:
    (1000 * ACHIEVEMENTS_LAMBDA_MAXIMUM_CONCURRENCY) /
    STEAM_ACHIEVEMENTS_CALLS_PER_SECOND_ACROSS_INSTANCES,
});

/**
 * Best-effort achievements stage. Never touches ImportJob totals or status;
 * only `achievementsReadable`. Every write is idempotent, so a redelivered
 * chunk simply re-reads. 429/5xx throw so SQS retries the chunk.
 */
export async function runAchievementsMessage(args: {
  message: AchievementsMessage;
  receiveCount: number;
}): Promise<void> {
  const { message, receiveCount } = args;
  const log = logger.child({ jobId: message.jobId, receiveCount });

  const job = await prisma.importJob.findUnique({
    where: { id: message.jobId },
    select: {
      userId: true,
      storefrontAccountId: true,
      achievementsReadable: true,
    },
  });
  if (!job) {
    log.info("Dropping achievements message for an unknown job");
    return;
  }
  if (job.achievementsReadable === false) {
    log.info("Skipping achievements chunk: game details are private");
    return;
  }

  for (const appId of message.appIds) {
    await steamPacer.waitForTurn();
    try {
      const result = await fetchPlayerAchievements(
        job.storefrontAccountId,
        appId
      );
      if (result.kind === "no-stats") {
        await upsertSteamAchievementProbe(job.userId, appId, false);
        continue;
      }
      await insertSteamAchievementUnlocks(job.userId, appId, result.unlocks);
      await upsertSteamAchievementProbe(job.userId, appId, true);
    } catch (error) {
      if (error instanceof SteamProfilePrivateError) {
        await markAchievementsUnreadable(message.jobId);
        log.info("Steam game details are private; skipping the rest");
        return;
      }
      throw error;
    }
  }
}
