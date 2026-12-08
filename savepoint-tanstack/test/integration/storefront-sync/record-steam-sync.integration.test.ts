/**
 * Integration tests for spec 033 task 9.1: `recordSteamSync` records Steam play
 * history (playtime deltas + last-played dates) and upserts the library in ONE
 * transaction, so an SQS redelivery or a crash can neither double-count nor lose
 * history.
 */
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { recordSteamSync } from "@/entities/imported-game/api/record-steam-sync.server";
import { upsertImportedGamesBatchInTx } from "@/entities/imported-game/api/upsert-imported-games-batch.server";
import type { SteamImportedGameInput } from "@/entities/imported-game/model/types";

import { createImportedGame, createImportJob } from "../../factories/db.ts";
import { createUser } from "../../factories/index.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";

vi.mock(
  "@/entities/imported-game/api/upsert-imported-games-batch.server",
  async (importOriginal) => {
    const original =
      await importOriginal<
        typeof import("@/entities/imported-game/api/upsert-imported-games-batch.server")
      >();
    return {
      ...original,
      upsertImportedGamesBatchInTx: vi.fn(
        original.upsertImportedGamesBatchInTx
      ),
    };
  }
);

const ACCOUNT_A = "76561198000000001";
const ACCOUNT_B = "76561198000000002";
const HOURS = 60;
const JUN_10 = new Date("2026-06-10T12:00:00.000Z");
const OCT_12 = new Date("2026-10-12T09:30:00.000Z");
const BEFORE_FLOOR = new Date("2025-06-01T00:00:00.000Z");

let db: IsolatedDatabase;
let aliceId: string;

beforeAll(async () => {
  db = await setupIsolatedDatabase("storefront-sync-record-steam-sync");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

beforeEach(async () => {
  vi.mocked(upsertImportedGamesBatchInTx).mockClear();
  await db.prisma.steamPlaytimeDelta.deleteMany();
  await db.prisma.steamLastPlayed.deleteMany();
  await db.prisma.importJob.deleteMany();
  await db.prisma.importedGame.deleteMany();
  await db.prisma.user.deleteMany();
  aliceId = (await createUser(db.prisma, { steamId64: ACCOUNT_A })).id;
});

function steamGame(
  storefrontGameId: string,
  overrides: Partial<SteamImportedGameInput> = {}
): SteamImportedGameInput {
  return {
    storefrontGameId,
    name: `Game ${storefrontGameId}`,
    playtime: 0,
    playtimeWindows: 0,
    playtimeMac: 0,
    playtimeLinux: 0,
    lastPlayedAt: null,
    imgIconUrl: null,
    imgLogoUrl: null,
    ...overrides,
  };
}

async function startJob(
  storefrontAccountId = ACCOUNT_A,
  userId = aliceId
): Promise<{ id: string; userId: string; storefrontAccountId: string }> {
  const job = await createImportJob(db.prisma, {
    userId,
    status: "GATHERING",
    storefrontAccountId,
  });
  return {
    id: job.id,
    userId: job.userId,
    storefrontAccountId: job.storefrontAccountId,
  };
}

async function finishJob(jobId: string): Promise<void> {
  await db.prisma.importJob.update({
    where: { id: jobId },
    data: { status: "FINISHED", finishedAt: new Date() },
  });
}

async function runSync(
  games: SteamImportedGameInput[],
  storefrontAccountId = ACCOUNT_A
): Promise<void> {
  const job = await startJob(storefrontAccountId);
  await recordSteamSync(job, games);
  await finishJob(job.id);
}

const elements = {
  deltas: async () =>
    (
      await db.prisma.steamPlaytimeDelta.findMany({
        where: { userId: aliceId },
        orderBy: [{ storefrontGameId: "asc" }, { minutes: "asc" }],
      })
    ).map((row) => ({
      storefrontGameId: row.storefrontGameId,
      minutes: row.minutes,
    })),
  lastPlayed: async () =>
    (
      await db.prisma.steamLastPlayed.findMany({
        where: { userId: aliceId },
        orderBy: [{ storefrontGameId: "asc" }, { playedAt: "asc" }],
      })
    ).map((row) => ({
      storefrontGameId: row.storefrontGameId,
      playedAt: row.playedAt,
    })),
  playtimeByGame: async () =>
    Object.fromEntries(
      (
        await db.prisma.importedGame.findMany({
          where: { userId: aliceId },
        })
      ).map((row) => [row.storefrontGameId, row.playtime])
    ),
  job: (jobId: string) =>
    db.prisma.importJob.findUniqueOrThrow({ where: { id: jobId } }),
};

describe("recordSteamSync", () => {
  describe("given the first recorded sync of the account", () => {
    let job: Awaited<ReturnType<typeof startJob>>;
    let result: Awaited<ReturnType<typeof recordSteamSync>>;

    beforeEach(async () => {
      await createImportedGame(db.prisma, {
        userId: aliceId,
        storefrontGameId: "10",
        playtime: 100,
      });
      job = await startJob();
      await db.prisma
        .$executeRaw`UPDATE "ImportJob" SET "updatedAt" = '2020-01-01' WHERE "id" = ${job.id}`;
      result = await recordSteamSync(job, [
        steamGame("10", { playtime: 6000, lastPlayedAt: JUN_10 }),
        steamGame("20", { playtime: 300, lastPlayedAt: OCT_12 }),
        steamGame("30", { playtime: 50, lastPlayedAt: BEFORE_FLOOR }),
      ]);
    });

    it("records no playtime delta, even for a game already stored", async () => {
      expect(await elements.deltas()).toEqual([]);
    });

    it("records every last-played date at or after the floor", async () => {
      expect(await elements.lastPlayed()).toEqual([
        { storefrontGameId: "10", playedAt: JUN_10 },
        { storefrontGameId: "20", playedAt: OCT_12 },
      ]);
    });

    it("stores the library and reports created and updated counts", async () => {
      expect(await elements.playtimeByGame()).toEqual({
        "10": 6000,
        "20": 300,
        "30": 50,
      });
      expect(result).toMatchObject({ created: 2, updated: 1 });
    });

    it("marks the job as recorded and refreshes its heartbeat", async () => {
      const recorded = await elements.job(job.id);

      expect(recorded.playHistoryRecordedAt).not.toBeNull();
      expect(recorded.updatedAt.getFullYear()).toBeGreaterThan(2020);
    });
  });

  describe("given a recorded sync on Nov 1 (spec 2.9)", () => {
    beforeEach(async () => {
      await runSync([
        steamGame("10", { playtime: 100 * HOURS }),
        steamGame("30", { playtime: 7 * HOURS }),
      ]);
    });

    describe("when the Dec 10 sync shows 112 h and a game that was missing at 5 h", () => {
      beforeEach(async () => {
        await runSync([
          steamGame("10", { playtime: 112 * HOURS }),
          steamGame("30", { playtime: 7 * HOURS }),
          steamGame("20", { playtime: 5 * HOURS }),
        ]);
      });

      it("counts the 12 h increase and the new game's full 5 h, and nothing else", async () => {
        expect(await elements.deltas()).toEqual([
          { storefrontGameId: "10", minutes: 12 * HOURS },
          { storefrontGameId: "20", minutes: 5 * HOURS },
        ]);
      });
    });

    describe("when Steam lowers a game's playtime and a later sync raises it again", () => {
      beforeEach(async () => {
        await runSync([steamGame("10", { playtime: 90 * HOURS })]);
        await runSync([steamGame("10", { playtime: 95 * HOURS })]);
      });

      it("records nothing for the decrease and counts the later increase from the lowered baseline", async () => {
        expect(await elements.deltas()).toEqual([
          { storefrontGameId: "10", minutes: 5 * HOURS },
        ]);
      });
    });

    describe("when the user's Steam account changed since the last recorded sync", () => {
      beforeEach(async () => {
        await runSync(
          [steamGame("10", { playtime: 500 * HOURS, lastPlayedAt: OCT_12 })],
          ACCOUNT_B
        );
      });

      it("treats it as a first sync: no delta, last-played dates recorded", async () => {
        expect(await elements.deltas()).toEqual([]);
        expect(await elements.lastPlayed()).toEqual([
          { storefrontGameId: "10", playedAt: OCT_12 },
        ]);
      });
    });

    describe("when the last-played date moved since the last recorded sync", () => {
      beforeEach(async () => {
        await runSync([
          steamGame("10", { playtime: 100 * HOURS, lastPlayedAt: JUN_10 }),
        ]);
        await runSync([
          steamGame("10", { playtime: 100 * HOURS, lastPlayedAt: OCT_12 }),
        ]);
      });

      it("keeps every recorded last-played date", async () => {
        expect(await elements.lastPlayed()).toEqual([
          { storefrontGameId: "10", playedAt: JUN_10 },
          { storefrontGameId: "10", playedAt: OCT_12 },
        ]);
      });
    });
  });

  describe("given an earlier sync that never recorded history (before release)", () => {
    beforeEach(async () => {
      await finishJob((await startJob()).id);
      await createImportedGame(db.prisma, {
        userId: aliceId,
        storefrontGameId: "10",
        playtime: 100,
      });
      await runSync([steamGame("10", { playtime: 6000 })]);
    });

    it("still counts as the first recorded sync", async () => {
      expect(await elements.deltas()).toEqual([]);
    });
  });

  describe("given another user's recorded sync for the same Steam account id", () => {
    beforeEach(async () => {
      const bob = await createUser(db.prisma, { steamId64: ACCOUNT_A });
      const bobsJob = await startJob(ACCOUNT_A, bob.id);
      await recordSteamSync(bobsJob, [steamGame("10", { playtime: 100 })]);
      await finishJob(bobsJob.id);
      await runSync([steamGame("10", { playtime: 6000 })]);
    });

    it("does not make the user's own sync a later one", async () => {
      expect(await elements.deltas()).toEqual([]);
    });
  });

  describe("given the same job is delivered twice (SQS at-least-once)", () => {
    let job: Awaited<ReturnType<typeof startJob>>;
    const payload = [
      steamGame("10", { playtime: 112 * HOURS, lastPlayedAt: OCT_12 }),
      steamGame("20", { playtime: 5 * HOURS, lastPlayedAt: OCT_12 }),
    ];

    beforeEach(async () => {
      await runSync([
        steamGame("10", { playtime: 100 * HOURS, lastPlayedAt: JUN_10 }),
      ]);
      job = await startJob();
      await recordSteamSync(job, payload);
      await recordSteamSync(job, payload);
    });

    it("does not double-count playtime", async () => {
      expect(await elements.deltas()).toEqual([
        { storefrontGameId: "10", minutes: 12 * HOURS },
        { storefrontGameId: "20", minutes: 5 * HOURS },
      ]);
    });

    it("does not duplicate last-played dates", async () => {
      expect(await elements.lastPlayed()).toEqual([
        { storefrontGameId: "10", playedAt: JUN_10 },
        { storefrontGameId: "10", playedAt: OCT_12 },
        { storefrontGameId: "20", playedAt: OCT_12 },
      ]);
    });
  });

  describe("given the first delivery of the first recorded sync is redelivered", () => {
    beforeEach(async () => {
      const job = await startJob();
      const payload = [
        steamGame("10", { playtime: 6000, lastPlayedAt: JUN_10 }),
      ];
      await recordSteamSync(job, payload);
      await recordSteamSync(job, [steamGame("10", { playtime: 6600 })]);
    });

    it("still counts it as the first recorded sync, not as its own predecessor", async () => {
      expect(await elements.deltas()).toEqual([]);
    });
  });

  describe("given a failure partway through the transaction", () => {
    let job: Awaited<ReturnType<typeof startJob>>;
    let attempt: Promise<unknown>;

    beforeEach(async () => {
      await runSync([
        steamGame("10", { playtime: 100 * HOURS, lastPlayedAt: JUN_10 }),
      ]);
      job = await startJob();
      vi.mocked(upsertImportedGamesBatchInTx).mockRejectedValueOnce(
        new Error("connection reset")
      );
      attempt = recordSteamSync(job, [
        steamGame("10", { playtime: 112 * HOURS, lastPlayedAt: OCT_12 }),
        steamGame("20", { playtime: 5 * HOURS, lastPlayedAt: OCT_12 }),
      ]);
    });

    it("rejects with the original error", async () => {
      await expect(attempt).rejects.toThrow("connection reset");
    });

    it("rolls everything back: no deltas, no last-played, baseline unchanged, no marker", async () => {
      await attempt.catch(() => undefined);

      expect(await elements.deltas()).toEqual([]);
      expect(await elements.lastPlayed()).toEqual([
        { storefrontGameId: "10", playedAt: JUN_10 },
      ]);
      expect(await elements.playtimeByGame()).toEqual({ "10": 100 * HOURS });
      expect((await elements.job(job.id)).playHistoryRecordedAt).toBeNull();
    });

    it("counts the full increase once when the message is redelivered", async () => {
      await attempt.catch(() => undefined);

      await recordSteamSync(job, [
        steamGame("10", { playtime: 112 * HOURS, lastPlayedAt: OCT_12 }),
        steamGame("20", { playtime: 5 * HOURS, lastPlayedAt: OCT_12 }),
      ]);

      expect(await elements.deltas()).toEqual([
        { storefrontGameId: "10", minutes: 12 * HOURS },
        { storefrontGameId: "20", minutes: 5 * HOURS },
      ]);
    });
  });

  describe("given a library larger than one insert chunk", () => {
    it("records a delta for every game across chunks", async () => {
      const count = 1200;
      await runSync(
        Array.from({ length: count }, (_unused, index) =>
          steamGame(String(1000 + index), { playtime: 10 })
        )
      );

      await runSync(
        Array.from({ length: count }, (_unused, index) =>
          steamGame(String(1000 + index), {
            playtime: 25,
            lastPlayedAt: OCT_12,
          })
        )
      );

      expect(await db.prisma.steamPlaytimeDelta.count()).toBe(count);
      expect(await db.prisma.steamLastPlayed.count()).toBe(count);
    });
  });
});
