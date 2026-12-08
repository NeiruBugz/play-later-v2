/**
 * Spec 033 task 10.1: the best-effort achievements stage. Steam is stubbed at
 * the HTTP edge (`GetPlayerAchievements`); gather enqueues through a recording
 * queue so the enqueue rules and failure isolation are observable.
 */
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { runAchievementsMessage } from "@/features/storefront-sync/api/achievements.worker";
import { runGatherMessage } from "@/features/storefront-sync/api/gather.worker";
import { igdbFetch } from "@/shared/api/igdb/fetch";
import type { SyncQueue } from "@/shared/api/queue";

import { createImportJob } from "../../factories/db.ts";
import { createUser } from "../../factories/index.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";
import {
  externalGamesResponder,
  STEAM_ID_64,
} from "../storefront-sync/stubs.ts";

vi.mock("@/shared/api/igdb/fetch", () => ({ igdbFetch: vi.fn() }));

const JUN_10_UNIX = Math.floor(
  new Date("2026-06-10T12:00:00.000Z").getTime() / 1000
);
const BEFORE_FLOOR_UNIX = Math.floor(
  new Date("2025-06-01T00:00:00.000Z").getTime() / 1000
);

let db: IsolatedDatabase;
let userId: string;
let jobId: string;

beforeAll(async () => {
  db = await setupIsolatedDatabase("steam-achievements");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

beforeEach(async () => {
  vi.mocked(igdbFetch).mockReset();
  vi.mocked(igdbFetch).mockImplementation(externalGamesResponder({}));
  await db.prisma.steamAchievementUnlock.deleteMany();
  await db.prisma.steamAchievementProbe.deleteMany();
  await db.prisma.steamPlaytimeDelta.deleteMany();
  await db.prisma.steamLastPlayed.deleteMany();
  await db.prisma.importJob.deleteMany();
  await db.prisma.importedGame.deleteMany();
  await db.prisma.user.deleteMany();
  userId = (await createUser(db.prisma, { steamId64: STEAM_ID_64 })).id;
  jobId = (
    await createImportJob(db.prisma, {
      userId,
      storefrontAccountId: STEAM_ID_64,
      status: "LOOKING_UP",
      totalChunks: 3,
      doneChunkIndexes: [0],
    })
  ).id;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

type Reply = { status: number; body: unknown };

function stubAchievements(byAppId: Record<string, Reply>) {
  const fetchMock = vi.fn(async (url: string) => {
    const appId = new URL(url).searchParams.get("appid") ?? "";
    const reply = byAppId[appId];
    if (!reply) throw new Error(`Unexpected appid ${appId}`);
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const okReply = (
  items: { apiname: string; achieved: number; unlocktime: number }[]
): Reply => ({
  status: 200,
  body: { playerstats: { success: true, achievements: items } },
});

const run = (appIds: string[]) =>
  runAchievementsMessage({
    message: { v: 1, jobId, chunkIndex: 0, appIds },
    receiveCount: 1,
  });

const readJob = () =>
  db.prisma.importJob.findUniqueOrThrow({ where: { id: jobId } });

describe("runAchievementsMessage", () => {
  describe("given a game with unlocked achievements", () => {
    const replies = {
      "10": okReply([
        { apiname: "A", achieved: 1, unlocktime: JUN_10_UNIX },
        { apiname: "LOCKED", achieved: 0, unlocktime: 0 },
        { apiname: "OLD", achieved: 1, unlocktime: BEFORE_FLOOR_UNIX },
      ]),
    };

    it("stores unlocks above the floor and a hasStats probe", async () => {
      stubAchievements(replies);

      await run(["10"]);

      const unlocks = await db.prisma.steamAchievementUnlock.findMany();
      expect(
        unlocks.map((u) => [u.apiName, u.unlockedAt.toISOString()])
      ).toEqual([["A", "2026-06-10T12:00:00.000Z"]]);
      const probe = await db.prisma.steamAchievementProbe.findFirstOrThrow();
      expect([probe.storefrontGameId, probe.hasStats]).toEqual(["10", true]);
    });

    it("is idempotent when the chunk is delivered twice", async () => {
      stubAchievements(replies);

      await run(["10"]);
      await run(["10"]);

      expect(await db.prisma.steamAchievementUnlock.count()).toBe(1);
      expect(await db.prisma.steamAchievementProbe.count()).toBe(1);
    });

    it("leaves the ImportJob totals and status untouched", async () => {
      stubAchievements(replies);
      const before = await readJob();

      await run(["10"]);

      const after = await readJob();
      expect({
        status: after.status,
        totalChunks: after.totalChunks,
        doneChunkIndexes: after.doneChunkIndexes,
        finishedAt: after.finishedAt,
      }).toEqual({
        status: before.status,
        totalChunks: before.totalChunks,
        doneChunkIndexes: before.doneChunkIndexes,
        finishedAt: before.finishedAt,
      });
    });
  });

  describe("given a game without stats", () => {
    it("writes a hasStats=false probe and no unlocks", async () => {
      stubAchievements({
        "20": {
          status: 400,
          body: {
            playerstats: {
              success: false,
              error: "Requested app has no stats",
            },
          },
        },
      });

      await run(["20"]);

      const probe = await db.prisma.steamAchievementProbe.findFirstOrThrow();
      expect([probe.storefrontGameId, probe.hasStats]).toEqual(["20", false]);
      expect(await db.prisma.steamAchievementUnlock.count()).toBe(0);
    });
  });

  describe("given private game details", () => {
    it("flags the job unreadable and skips the remaining games", async () => {
      const fetchMock = stubAchievements({
        "10": {
          status: 403,
          body: { playerstats: { error: "Profile is not public" } },
        },
        "11": okReply([{ apiname: "B", achieved: 1, unlocktime: JUN_10_UNIX }]),
      });

      await run(["10", "11"]);

      expect((await readJob()).achievementsReadable).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(await db.prisma.steamAchievementUnlock.count()).toBe(0);
    });

    it("skips later chunks of a job already flagged unreadable", async () => {
      await db.prisma.importJob.update({
        where: { id: jobId },
        data: { achievementsReadable: false },
      });
      const fetchMock = stubAchievements({});

      await run(["10"]);

      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe("given Steam rate limits the request", () => {
    it("throws so SQS retries, keeping earlier games' writes", async () => {
      stubAchievements({
        "10": okReply([{ apiname: "A", achieved: 1, unlocktime: JUN_10_UNIX }]),
        "11": { status: 429, body: {} },
      });

      await expect(run(["10", "11"])).rejects.toThrow();

      expect(await db.prisma.steamAchievementUnlock.count()).toBe(1);
      expect((await readJob()).achievementsReadable).toBeNull();
    });
  });
});

describe("gather enqueues achievements best-effort", () => {
  beforeEach(async () => {
    await db.prisma.importJob.deleteMany();
  });

  function stubOwnedGames() {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              response: {
                game_count: 1,
                games: [
                  {
                    appid: 10,
                    name: "Game 10",
                    playtime_forever: 60,
                    rtime_last_played: JUN_10_UNIX,
                  },
                ],
              },
            }),
            { status: 200 }
          )
      )
    );
  }

  function recordingQueue(failAchievements: boolean) {
    const sent: { queue: string; bodies: unknown[] }[] = [];
    const queue: SyncQueue = {
      async send() {},
      async sendBatch(name, bodies) {
        if (name === "achievements" && failAchievements) {
          throw new Error("SQS down");
        }
        sent.push({ queue: name, bodies });
      },
    };
    return { queue, sent };
  }

  it("enqueues this year's last-played games on the first sync", async () => {
    stubOwnedGames();
    const { queue, sent } = recordingQueue(false);
    const gatherJob = await createImportJob(db.prisma, {
      userId,
      storefrontAccountId: STEAM_ID_64,
      status: "QUEUED",
    });

    await runGatherMessage({
      message: { v: 1, jobId: gatherJob.id },
      receiveCount: 1,
      queue,
    });

    const achievements = sent.filter((s) => s.queue === "achievements");
    expect(achievements.flatMap((s) => s.bodies)).toEqual([
      { v: 1, jobId: gatherJob.id, chunkIndex: 0, appIds: ["10"] },
    ]);
  });

  it("completes the sync when the achievements enqueue fails", async () => {
    stubOwnedGames();
    const { queue, sent } = recordingQueue(true);
    const gatherJob = await createImportJob(db.prisma, {
      userId,
      storefrontAccountId: STEAM_ID_64,
      status: "QUEUED",
    });

    await expect(
      runGatherMessage({
        message: { v: 1, jobId: gatherJob.id },
        receiveCount: 1,
        queue,
      })
    ).resolves.toBeUndefined();

    expect(sent.some((s) => s.queue === "enrich")).toBe(true);
    const after = await db.prisma.importJob.findUniqueOrThrow({
      where: { id: gatherJob.id },
    });
    expect(after.status).not.toBe("FAILED");
  });
});
