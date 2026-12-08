import { prisma } from "@/shared/lib/db.server";

import { Prisma } from "../../../../shared/lib/prisma/client.ts";
import {
  computeSteamHistory,
  type SteamHistory,
  type SteamLastPlayedInput,
  type SteamPlaytimeDeltaInput,
} from "../model/compute-steam-history";
import type {
  SteamImportedGameInput,
  UpsertImportedGamesBatchResult,
} from "../model/types";
import { upsertImportedGamesBatchInTx } from "./upsert-imported-games-batch.server";

const INSERT_CHUNK_SIZE = 500;
const TRANSACTION_TIMEOUT_MS = 60_000;

export type RecordedSteamSync = UpsertImportedGamesBatchResult & {
  history: SteamHistory & { isFirstRecordedSync: boolean };
};

export type RecordSteamSyncJob = {
  id: string;
  userId: string;
  storefrontAccountId: string;
};

/**
 * Persist one Steam sync: the play history it adds (playtime deltas, last-played
 * dates), the library upsert and the job's `playHistoryRecordedAt` marker, all in
 * ONE transaction behind a per-user advisory lock.
 *
 * Delta idempotency comes from the transaction: a redelivered message either finds
 * the baseline unmoved (the first attempt rolled back, so the same delta is
 * recomputed) or moved (the delta is 0 or only the true new increase). There is
 * deliberately no per-job unique key, which would drop a legitimate second increase.
 * The lock serialises a rare concurrent duplicate delivery.
 *
 * The first recorded sync of an account (including a changed account) has nothing
 * to compare with, so it records no delta. "Earlier recorded sync" means another
 * STEAM job of the same user and account with `playHistoryRecordedAt` set.
 */
export async function recordSteamSync(
  job: RecordSteamSyncJob,
  games: SteamImportedGameInput[]
): Promise<RecordedSteamSync> {
  const { id: jobId, userId, storefrontAccountId } = job;

  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('steam-sync:' || ${userId}::text))`;

      const baseline = await tx.importedGame.findMany({
        where: { userId, storefront: "STEAM", deletedAt: null },
        select: { storefrontGameId: true, playtime: true, lastPlayedAt: true },
      });
      const earlierRecordedSync = await tx.importJob.findFirst({
        where: {
          userId,
          storefront: "STEAM",
          storefrontAccountId,
          playHistoryRecordedAt: { not: null },
          id: { not: jobId },
        },
        select: { id: true },
      });

      const { playtimeDeltas, lastPlayed } = computeSteamHistory(
        baseline.flatMap((row) =>
          row.storefrontGameId === null
            ? []
            : [{ ...row, storefrontGameId: row.storefrontGameId }]
        ),
        games,
        earlierRecordedSync !== null
      );

      await insertPlaytimeDeltas(tx, userId, playtimeDeltas);
      await insertLastPlayed(tx, userId, lastPlayed);
      const result = await upsertImportedGamesBatchInTx(
        tx,
        userId,
        games,
        "STEAM"
      );

      await tx.$executeRaw`
        UPDATE "ImportJob"
        SET "playHistoryRecordedAt" = now(), "updatedAt" = now()
        WHERE "id" = ${jobId}
      `;

      return {
        ...result,
        history: {
          playtimeDeltas,
          lastPlayed,
          isFirstRecordedSync: earlierRecordedSync === null,
        },
      };
    },
    { timeout: TRANSACTION_TIMEOUT_MS }
  );
}

async function insertPlaytimeDeltas(
  tx: Prisma.TransactionClient,
  userId: string,
  deltas: SteamPlaytimeDeltaInput[]
): Promise<void> {
  for (let start = 0; start < deltas.length; start += INSERT_CHUNK_SIZE) {
    const chunk = deltas.slice(start, start + INSERT_CHUNK_SIZE);
    await tx.$executeRaw`
      INSERT INTO "SteamPlaytimeDelta" ("id", "userId", "storefrontGameId", "minutes")
      SELECT gen_random_uuid()::text, ${userId}, v."storefrontGameId", v."minutes"
      FROM unnest(
        ${chunk.map((delta) => delta.storefrontGameId)}::text[],
        ${chunk.map((delta) => delta.minutes)}::int[]
      ) AS v("storefrontGameId", "minutes")
    `;
  }
}

async function insertLastPlayed(
  tx: Prisma.TransactionClient,
  userId: string,
  entries: SteamLastPlayedInput[]
): Promise<void> {
  for (let start = 0; start < entries.length; start += INSERT_CHUNK_SIZE) {
    const chunk = entries.slice(start, start + INSERT_CHUNK_SIZE);
    await tx.$executeRaw`
      INSERT INTO "SteamLastPlayed" ("id", "userId", "storefrontGameId", "playedAt")
      SELECT gen_random_uuid()::text, ${userId}, v."storefrontGameId", v."playedAt"
      FROM unnest(
        ${chunk.map((entry) => entry.storefrontGameId)}::text[],
        ${chunk.map((entry) => entry.playedAt.toISOString())}::timestamp(3)[]
      ) AS v("storefrontGameId", "playedAt")
      ON CONFLICT ("userId", "storefrontGameId", "playedAt") DO NOTHING
    `;
  }
}
