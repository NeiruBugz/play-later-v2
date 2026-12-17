import { claimGather } from "@/entities/import-job/api/claim-gather.server";
import { failImportJob } from "@/entities/import-job/api/fail-import-job.server";
import { recordGatherPlan } from "@/entities/import-job/api/record-gather-plan.server";
import type { ImportFailureCode } from "@/entities/import-job/model";
import { countRefreshedImportedGames } from "@/entities/imported-game/api/count-refreshed-imported-games.server";
import { findFreshNoStatsProbes } from "@/entities/imported-game/api/find-fresh-no-stats-probes.server";
import { findLookupCandidates } from "@/entities/imported-game/api/find-lookup-candidates.server";
import {
  recordSteamSync,
  type RecordedSteamSync,
} from "@/entities/imported-game/api/record-steam-sync.server";
import { resolveImportedGamesFromCatalogue } from "@/entities/imported-game/api/resolve-imported-games-from-catalogue.server";
import type { SteamImportedGameInput } from "@/entities/imported-game/model/types";
import type { SyncQueue } from "@/shared/api/queue";
import {
  SteamApiUnavailableError,
  SteamProfilePrivateError,
  SteamRateLimitError,
} from "@/shared/api/steam/errors";
import {
  fetchOwnedGames,
  type OwnedGame,
} from "@/shared/api/steam/steam-fetch";
import { createLogger } from "@/shared/lib";

import {
  MAX_APP_IDS_PER_ACHIEVEMENTS_CHUNK,
  MAX_IMPORTED_GAME_IDS_PER_CHUNK,
  type AchievementsMessage,
  type EnrichMessage,
  type GatherMessage,
} from "../model/messages";
import { selectAchievementGames } from "../model/select-achievement-games";

const logger = createLogger({ service: "storefront-sync-gather" });

type GatherRunSummary =
  | { outcome: "not-gatherable" | "steam-failed" | "left-gathering" | "failed" }
  | {
      outcome: "queued";
      owned: number;
      candidates: number;
      totalChunks: number;
    };

export async function runGatherMessage(args: {
  message: GatherMessage;
  receiveCount: number;
  queue: SyncQueue;
}): Promise<void> {
  const startedAt = performance.now();
  let summary: GatherRunSummary = { outcome: "failed" };
  try {
    summary = await gather(args);
  } finally {
    logger.info(
      {
        jobId: args.message.jobId,
        receiveCount: args.receiveCount,
        ...summary,
        ms: Math.round(performance.now() - startedAt),
      },
      "Gather processed"
    );
  }
}

async function gather(args: {
  message: GatherMessage;
  receiveCount: number;
  queue: SyncQueue;
}): Promise<GatherRunSummary> {
  const { message, receiveCount, queue } = args;
  const job = await claimGather(message.jobId);
  if (!job) {
    return { outcome: "not-gatherable" };
  }

  const refreshedGames = await countRefreshedImportedGames(
    job.userId,
    job.storefront,
    job.createdAt
  );

  const ownedGames = await fetchOwnedGamesOrFailJob(job);
  if (!ownedGames) {
    return { outcome: "steam-failed" };
  }

  const recorded = await recordSteamSync(job, ownedGames.map(adaptOwnedGame));
  await enqueueAchievementChunks({ job, recorded, queue, receiveCount });

  await resolveImportedGamesFromCatalogue(job.userId, job.storefront);
  const candidates = await findLookupCandidates(job.userId, job.storefront, {
    includeResolved: true,
  });
  const needsLookup = candidates.filter(
    (candidate) => candidate.gameId === null
  );
  const chunkedRows = job.addAllToLibrary ? candidates : needsLookup;
  const chunks = chunkRows(chunkedRows);

  const plan = await recordGatherPlan(job.id, {
    totalToLookUp: candidates.length,
    lookedUp: candidates.length - needsLookup.length,
    refreshedGames,
    totalChunks: chunks.length,
  });
  if (!plan) {
    return { outcome: "left-gathering" };
  }

  const messages = chunks.map(
    (rows, chunkIndex) =>
      ({
        v: 1,
        jobId: job.id,
        chunkIndex,
        importedGameIds: rows.map((row) => row.id),
        lookupCount: rows.filter((row) => row.gameId === null).length,
      }) satisfies EnrichMessage
  );
  await queue.sendBatch("enrich", messages);

  return {
    outcome: "queued",
    owned: ownedGames.length,
    candidates: candidates.length,
    totalChunks: chunks.length,
  };
}

async function enqueueAchievementChunks(args: {
  job: { id: string; userId: string };
  recorded: RecordedSteamSync;
  queue: SyncQueue;
  receiveCount: number;
}): Promise<void> {
  const { job, recorded, queue, receiveCount } = args;
  try {
    const { playtimeDeltas, lastPlayed, isFirstRecordedSync } =
      recorded.history;
    const candidateIds = [
      ...playtimeDeltas.map((delta) => delta.storefrontGameId),
      ...lastPlayed.map((entry) => entry.storefrontGameId),
    ];
    const skipGameIds = await findFreshNoStatsProbes(job.userId, candidateIds);
    const appIds = selectAchievementGames({
      deltas: playtimeDeltas,
      lastPlayed,
      isFirstRecordedSync,
      skipGameIds,
      now: new Date(),
    });
    const messages = chunkRows(appIds, MAX_APP_IDS_PER_ACHIEVEMENTS_CHUNK).map(
      (chunk, chunkIndex) =>
        ({
          v: 1,
          jobId: job.id,
          chunkIndex,
          appIds: chunk,
        }) satisfies AchievementsMessage
    );
    await queue.sendBatch("achievements", messages);
  } catch (error) {
    logger.warn(
      { jobId: job.id, receiveCount, error },
      "Achievements enqueue failed; continuing the sync without them"
    );
  }
}

async function fetchOwnedGamesOrFailJob(job: {
  id: string;
  storefrontAccountId: string;
}): Promise<OwnedGame[] | null> {
  try {
    const ownedGames = await fetchOwnedGames(job.storefrontAccountId);
    if (ownedGames.length > 0) {
      return ownedGames;
    }
    await failImportJob(job.id, "PROFILE_PRIVATE");
    return null;
  } catch (error) {
    const failureCode = toFailureCode(error);
    if (failureCode === "UNKNOWN") {
      logger.error(
        { jobId: job.id, error },
        "Unexpected error while fetching owned games"
      );
    }
    await failImportJob(job.id, failureCode);
    return null;
  }
}

function toFailureCode(error: unknown): ImportFailureCode {
  if (error instanceof SteamProfilePrivateError) {
    return "PROFILE_PRIVATE";
  }
  if (error instanceof SteamApiUnavailableError) {
    return "STEAM_UNAVAILABLE";
  }
  if (error instanceof SteamRateLimitError) {
    return "RATE_LIMITED";
  }
  return "UNKNOWN";
}

function chunkRows<Row>(
  rows: Row[],
  size = MAX_IMPORTED_GAME_IDS_PER_CHUNK
): Row[][] {
  const chunks: Row[][] = [];
  for (let start = 0; start < rows.length; start += size) {
    chunks.push(rows.slice(start, start + size));
  }
  return chunks;
}

function adaptOwnedGame(game: OwnedGame): SteamImportedGameInput {
  return {
    storefrontGameId: String(game.appId),
    name: game.name,
    playtime: game.playtimeForever,
    playtimeWindows: game.playtimeWindows,
    playtimeMac: game.playtimeMac,
    playtimeLinux: game.playtimeLinux,
    lastPlayedAt:
      game.rtimeLastPlayed && game.rtimeLastPlayed > 0
        ? new Date(game.rtimeLastPlayed * 1000)
        : null,
    imgIconUrl: game.imgIconUrl,
    imgLogoUrl: game.imgLogoUrl,
  };
}
