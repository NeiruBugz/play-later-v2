import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { bringGameIn } from "@/entities/game/api/bring-games-in.server";
import { igdbFetch } from "@/shared/api/igdb/fetch";
import {
  ConflictError,
  NotFoundError,
  UpstreamError,
} from "@/shared/lib/errors";

import { createGame } from "../factories/index.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../setup/isolated-db.ts";
import { installFakeIgdb } from "../support/fake-igdb.ts";

vi.mock("@/shared/api/igdb/fetch", () => ({ igdbFetch: vi.fn() }));

const igdb = installFakeIgdb(vi.mocked(igdbFetch));

const ENRICHMENT_CAP_MS = 1_500;
const IGDB_TIMES_SLOWER_THAN_THE_CAP_MS = 5_000;

const ELDEN_RING = {
  id: 76340,
  name: "Elden Ring",
  slug: "elden-ring",
  first_release_date: 1645747200,
};

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("bring-game-in");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

beforeEach(async () => {
  await db.prisma.libraryItem.deleteMany();
  await db.prisma.game.deleteMany();
  await db.prisma.user.deleteMany();
});

const elements = {
  gameRowsWithIgdbId: (igdbId: number) =>
    db.prisma.game.count({ where: { igdbId } }),
  storedGame: (igdbId: number) =>
    db.prisma.game.findUniqueOrThrow({ where: { igdbId } }),
};

describe(bringGameIn, () => {
  describe("given an IGDB id the catalogue does not have", () => {
    beforeEach(() => {
      igdb.seedGame({ ...ELDEN_RING, cover: { image_id: "co5s5v" } });
      igdb.seedTimesToBeat(ELDEN_RING.id, {
        hastily: 36_000,
        completely: 90_000,
      });
    });

    it("stores the game from IGDB's answer", async () => {
      const game = await bringGameIn(ELDEN_RING.id);

      expect(await elements.storedGame(ELDEN_RING.id)).toMatchObject({
        id: game.id,
        title: "Elden Ring",
        slug: "elden-ring",
        releaseDate: new Date("2022-02-25T00:00:00.000Z"),
      });
      expect(game.coverImage).toContain("co5s5v");
    });

    it("enriches the game before returning it", async () => {
      const game = await bringGameIn(ELDEN_RING.id);

      expect(game).toMatchObject({
        timeToCreditsSeconds: 36_000,
        timeToCompleteSeconds: 90_000,
      });
      expect(await elements.storedGame(ELDEN_RING.id)).toMatchObject({
        timeToCreditsSeconds: 36_000,
        timeToCompleteSeconds: 90_000,
      });
    });
  });

  describe("given a payload IGDB already answered with", () => {
    it("stores the game without asking IGDB for it again", async () => {
      const game = await bringGameIn({
        ...ELDEN_RING,
        genres: [],
        themes: [],
      });

      expect(game.igdbId).toBe(ELDEN_RING.id);
      expect(igdb.gameIdsRequested()).toEqual([]);
    });
  });

  describe("given the catalogue already has the game", () => {
    beforeEach(async () => {
      await createGame(db.prisma, {
        igdbId: ELDEN_RING.id,
        title: "Elden Ring (curated)",
        slug: "elden-ring-curated",
        timesToBeatFetchedAt: new Date(),
        categoriesFetchedAt: new Date(),
        coverImage: null,
      });
    });

    it("returns the stored game without asking IGDB for anything", async () => {
      const game = await bringGameIn(ELDEN_RING.id);

      expect(game).toMatchObject({
        title: "Elden Ring (curated)",
        slug: "elden-ring-curated",
      });
      expect(igdb.requests).toEqual([]);
    });

    it("keeps the stored row when given a payload with a different title", async () => {
      const game = await bringGameIn(ELDEN_RING);

      expect(game.title).toBe("Elden Ring (curated)");
      expect(await elements.gameRowsWithIgdbId(ELDEN_RING.id)).toBe(1);
    });
  });

  describe("given several people bring the same new game in at once", () => {
    it("leaves one row and returns the same game to everyone", async () => {
      const games = await Promise.all([
        bringGameIn(ELDEN_RING),
        bringGameIn(ELDEN_RING),
        bringGameIn(ELDEN_RING),
      ]);

      expect(new Set(games.map((game) => game.id)).size).toBe(1);
      expect(await elements.gameRowsWithIgdbId(ELDEN_RING.id)).toBe(1);
    });
  });

  describe("given IGDB does not know the id", () => {
    it("throws NotFoundError", async () => {
      await expect(bringGameIn(999_999)).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe("given IGDB is down and the catalogue does not have the game", () => {
    it("throws UpstreamError", async () => {
      igdb.failWith(new Error("IGDB 500"));

      await expect(bringGameIn(ELDEN_RING.id)).rejects.toBeInstanceOf(
        UpstreamError
      );
    });
  });

  describe("given the slug belongs to a different game", () => {
    it("throws ConflictError and stores nothing", async () => {
      await createGame(db.prisma, { igdbId: 1, slug: ELDEN_RING.slug });

      await expect(bringGameIn(ELDEN_RING)).rejects.toBeInstanceOf(
        ConflictError
      );
      expect(await elements.gameRowsWithIgdbId(ELDEN_RING.id)).toBe(0);
    });
  });

  describe("given IGDB fails while enriching", () => {
    it("still returns the stored game, to be enriched on a later view", async () => {
      await createGame(db.prisma, { igdbId: ELDEN_RING.id });
      igdb.failWith(new Error("IGDB 500"));

      const game = await bringGameIn(ELDEN_RING.id);

      expect(game.igdbId).toBe(ELDEN_RING.id);
      expect(game.timesToBeatFetchedAt).toBeNull();
    });
  });

  describe("given IGDB answers the times request slowly", () => {
    it("returns the game after at most the enrichment cap", async () => {
      await createGame(db.prisma, { igdbId: ELDEN_RING.id });
      igdb.seedTimesToBeat(ELDEN_RING.id, { hastily: 36_000 });
      igdb.answerSlowly(
        "/game_time_to_beats",
        IGDB_TIMES_SLOWER_THAN_THE_CAP_MS
      );
      const startedAt = Date.now();

      const game = await bringGameIn(ELDEN_RING.id);

      expect(Date.now() - startedAt).toBeLessThan(ENRICHMENT_CAP_MS + 1_000);
      expect(game.timeToCreditsSeconds).toBeNull();
    });
  });
});
