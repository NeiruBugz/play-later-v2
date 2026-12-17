import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { backfillGameEnrichment } from "@/entities/game/api/backfill-game-enrichment.server";
import { igdbFetch } from "@/shared/api/igdb/fetch";

import { createGame } from "../factories/index.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../setup/isolated-db.ts";
import { installFakeIgdb } from "../support/fake-igdb.ts";

vi.mock("@/shared/api/igdb/fetch", () => ({ igdbFetch: vi.fn() }));

const igdb = installFakeIgdb(vi.mocked(igdbFetch));
const NO_DELAY = { delayBetweenRequestsMs: 0 };

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("backfill-game-enrichment");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

beforeEach(async () => {
  await db.prisma.game.deleteMany();
});

function igdbKnowsTimesFor(knownIgdbIds: number[]) {
  for (const igdbId of knownIgdbIds) {
    igdb.seedTimesToBeat(igdbId, { hastily: 36_000, completely: 90_000 });
  }
}

describe(backfillGameEnrichment, () => {
  describe("given games that were never enriched", () => {
    let known: Awaited<ReturnType<typeof createGame>>;
    let unknown: Awaited<ReturnType<typeof createGame>>;

    beforeEach(async () => {
      known = await createGame(db.prisma);
      unknown = await createGame(db.prisma);
      igdbKnowsTimesFor([known.igdbId]);
    });

    it("fills in the time to credits for games IGDB knows", async () => {
      await backfillGameEnrichment(NO_DELAY);

      const reloaded = await db.prisma.game.findUniqueOrThrow({
        where: { id: known.id },
      });
      expect(reloaded.timeToCreditsSeconds).toBe(36_000);
    });

    it("reports how many games now have a credits time", async () => {
      const coverage = await backfillGameEnrichment(NO_DELAY);

      expect(coverage).toMatchObject({
        totalGames: 2,
        gamesWithCreditsTime: 1,
      });
    });

    it("leaves a game IGDB has no times for without a credits time", async () => {
      await backfillGameEnrichment(NO_DELAY);

      const reloaded = await db.prisma.game.findUniqueOrThrow({
        where: { id: unknown.id },
      });
      expect(reloaded.timeToCreditsSeconds).toBeNull();
    });
  });

  describe("given the backfill already ran", () => {
    beforeEach(async () => {
      const game = await createGame(db.prisma);
      await createGame(db.prisma);
      igdbKnowsTimesFor([game.igdbId]);
      await backfillGameEnrichment(NO_DELAY);
      igdb.clearRequests();
    });

    it("asks IGDB for nothing on a rerun", async () => {
      await backfillGameEnrichment(NO_DELAY);

      expect(igdb.requests).toEqual([]);
    });

    it("reports the same coverage on a rerun", async () => {
      const coverage = await backfillGameEnrichment(NO_DELAY);

      expect(coverage).toEqual({
        totalGames: 2,
        gamesWithCreditsTime: 1,
        gamesWithCategoriesChecked: 2,
        gamesWithAnyCategory: 0,
      });
    });
  });

  describe("given games whose genres and themes IGDB knows", () => {
    const ADVENTURE = { id: 31, name: "Adventure", slug: "adventure" };

    it("stores them and reports checked games apart from games with a category", async () => {
      const withGenre = await createGame(db.prisma);
      const withNothing = await createGame(db.prisma);
      igdb.seedGame({
        id: withGenre.igdbId,
        name: withGenre.title,
        slug: withGenre.slug,
        genres: [ADVENTURE],
      });
      igdb.seedGame({
        id: withNothing.igdbId,
        name: withNothing.title,
        slug: withNothing.slug,
      });

      const coverage = await backfillGameEnrichment(NO_DELAY);

      expect(coverage).toMatchObject({
        gamesWithCategoriesChecked: 2,
        gamesWithAnyCategory: 1,
      });
    });

    it("does not count legacy links on a game that was never checked", async () => {
      const game = await createGame(db.prisma);
      const legacyGenre = await db.prisma.genre.create({
        data: { igdbId: 777_001, name: "Legacy", slug: "legacy" },
      });
      await db.prisma.gameGenre.create({
        data: { gameId: game.id, genreId: legacyGenre.id },
      });
      igdb.failWith(new Error("IGDB 500"));

      const coverage = await backfillGameEnrichment(NO_DELAY);

      expect(coverage).toMatchObject({
        gamesWithCategoriesChecked: 0,
        gamesWithAnyCategory: 0,
      });
    });
  });

  describe("given a game that already has times and a cover tint but no categories", () => {
    let game: Awaited<ReturnType<typeof createGame>>;

    beforeEach(async () => {
      game = await createGame(db.prisma, {
        timesToBeatFetchedAt: new Date(),
        coverTintComputedAt: new Date(),
      });
      igdb.seedGame({
        id: game.igdbId,
        name: game.title,
        slug: game.slug,
        genres: [{ id: 31, name: "Adventure", slug: "adventure" }],
      });
      await backfillGameEnrichment(NO_DELAY);
    });

    it("picks it up and stores its categories", async () => {
      const reloaded = await db.prisma.game.findUniqueOrThrow({
        where: { id: game.id },
        include: { genres: true },
      });
      expect(reloaded.categoriesFetchedAt).toEqual(expect.any(Date));
      expect(reloaded.genres).toHaveLength(1);
    });

    it("asks IGDB for nothing on a rerun", async () => {
      igdb.clearRequests();

      await backfillGameEnrichment(NO_DELAY);

      expect(igdb.requests).toEqual([]);
    });
  });
});
