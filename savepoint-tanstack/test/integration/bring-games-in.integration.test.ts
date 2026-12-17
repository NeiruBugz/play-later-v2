import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  bringGamesIn,
  type GamePayload,
} from "@/entities/game/api/bring-games-in.server";
import releaseDatesFixture from "@/shared/api/igdb/__fixtures__/release-dates-live-2026-11-12.json";

import { createGame } from "../factories/index.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../setup/isolated-db.ts";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("bring-games-in");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

beforeEach(async () => {
  await db.prisma.game.deleteMany();
});

const payload = (id: number, overrides: Record<string, unknown> = {}) => ({
  id,
  name: `Game ${id}`,
  slug: `game-${id}`,
  ...overrides,
});

describe(bringGamesIn, () => {
  describe("given payloads for games not in the catalogue yet", () => {
    it("creates them and returns each by igdbId", async () => {
      const ids = await bringGamesIn([
        payload(1, { cover: { image_id: "co1" } }),
        payload(2),
      ]);

      const stored = await db.prisma.game.findMany({
        orderBy: { igdbId: "asc" },
      });
      expect(stored.map((g) => g.igdbId)).toEqual([1, 2]);
      expect([...ids].map(([igdbId, game]) => [igdbId, game.id])).toEqual([
        [1, stored[0]!.id],
        [2, stored[1]!.id],
      ]);
      expect(stored[0]).toMatchObject({
        title: "Game 1",
        slug: "game-1",
        coverImage:
          "https://images.igdb.com/igdb/image/upload/t_cover_big/co1.jpg",
      });
    });
  });

  describe("given a payload for a game that already exists", () => {
    it("returns the existing id and leaves the row alone", async () => {
      const existing = await createGame(db.prisma, {
        igdbId: 7,
        slug: "game-7",
        title: "Curated title",
      });

      const ids = await bringGamesIn([payload(7)]);

      expect(ids.get(7)?.id).toBe(existing.id);
      expect(
        (await db.prisma.game.findUniqueOrThrow({ where: { id: existing.id } }))
          .title
      ).toBe("Curated title");
    });
  });

  describe("given the same game twice in one batch", () => {
    it("creates it once", async () => {
      const ids = await bringGamesIn([payload(3), payload(3)]);

      expect(ids.size).toBe(1);
      expect(await db.prisma.game.count()).toBe(1);
    });
  });

  describe("given a new game whose slug belongs to another game", () => {
    it("leaves it out of the result and still creates the others", async () => {
      await createGame(db.prisma, { igdbId: 50, slug: "taken-slug" });

      const ids = await bringGamesIn([
        payload(51, { slug: "taken-slug" }),
        payload(52),
      ]);

      expect(ids.has(51)).toBe(false);
      expect(ids.has(52)).toBe(true);
    });
  });

  describe("given an empty batch", () => {
    it("returns an empty map", async () => {
      expect(await bringGamesIn([])).toEqual(new Map());
    });
  });
});

async function bringOneGameIn(payload: GamePayload) {
  const games = await bringGamesIn([payload]);
  return games.get(payload.id)!;
}

// ---------------------------------------------------------------------------
// Spec 029: release date and precision stored when a game is first brought in
// ---------------------------------------------------------------------------

type LiveReleaseGame =
  (typeof releaseDatesFixture.games)[keyof typeof releaseDatesFixture.games];

const utcMidnight = (isoDay: string) => new Date(`${isoDay}T00:00:00.000Z`);

function igdbPayloadFrom(liveGame: LiveReleaseGame) {
  return { ...liveGame, slug: `live-${liveGame.id}` };
}

function legacyDayPayload() {
  const { id, name, first_release_date } = releaseDatesFixture.games.day;
  return { id, name, slug: `live-${id}`, first_release_date };
}

type StoredGame = Awaited<ReturnType<typeof bringOneGameIn>>;

const SECONDS_IN_AN_HOUR = 3600;
const SECONDS_IN_A_DAY = 86_400;

describe("bringGamesIn release date", () => {
  const { games } = releaseDatesFixture;

  describe.each([
    {
      case: "an exact day",
      liveGame: games.day,
      releaseDate: "2026-11-13",
      precision: "DAY",
    },
    {
      case: "a month",
      liveGame: games.month,
      releaseDate: "2026-12-01",
      precision: "MONTH",
    },
    {
      case: "a year",
      liveGame: games.year,
      releaseDate: "2026-01-01",
      precision: "YEAR",
    },
    {
      case: "the first quarter",
      liveGame: games.q1,
      releaseDate: "2027-01-01",
      precision: "QUARTER",
    },
    {
      case: "the fourth quarter",
      liveGame: games.q4,
      releaseDate: "2026-10-01",
      precision: "QUARTER",
    },
    {
      case: "a full release after earlier alpha and beta entries",
      liveGame: games.mixedStatuses,
      releaseDate: "2027-07-01",
      precision: "QUARTER",
    },
    {
      case: "an exact early date followed by vaguer later entries",
      liveGame: games.exactEarlyVagueLater,
      releaseDate: "2026-03-03",
      precision: "DAY",
    },
  ])("given IGDB knows the release as $case", (scenario) => {
    let before: Date;
    let game: StoredGame;

    beforeEach(async () => {
      before = new Date();
      game = await bringOneGameIn(igdbPayloadFrom(scenario.liveGame));
    });

    it("stores the first day of the period at UTC midnight", () => {
      expect(game.releaseDate).toEqual(utcMidnight(scenario.releaseDate));
    });

    it("stores how precisely the date is known", () => {
      expect(game.releaseDatePrecision).toBe(scenario.precision);
    });

    it("stamps the moment the date was checked", () => {
      const checkedAt = game.releaseDateCheckedAt;
      expect(checkedAt?.getTime()).toBeGreaterThanOrEqual(before.getTime());
      expect(checkedAt?.getTime()).toBeLessThanOrEqual(Date.now());
    });
  });

  describe("given IGDB lists the release as to be announced", () => {
    let game: StoredGame;

    beforeEach(async () => {
      game = await bringOneGameIn(igdbPayloadFrom(games.tbd));
    });

    it("stores no date", () => {
      expect(game.releaseDate).toBeNull();
    });

    it("stores the to-be-announced precision", () => {
      expect(game.releaseDatePrecision).toBe("TBA");
    });

    it("stamps the moment the date was checked", () => {
      expect(game.releaseDateCheckedAt).toBeInstanceOf(Date);
    });
  });

  describe("given IGDB has dated entries but no first release date", () => {
    let game: StoredGame;

    beforeEach(async () => {
      game = await bringOneGameIn(igdbPayloadFrom(games.noFirstReleaseDate));
    });

    it("stores no date and no precision", () => {
      expect(game.releaseDate).toBeNull();
      expect(game.releaseDatePrecision).toBeNull();
    });

    it("still records that the catalogue was checked", () => {
      expect(game.releaseDateCheckedAt).toBeInstanceOf(Date);
    });
  });

  describe("given a payload without release dates", () => {
    let game: StoredGame;

    beforeEach(async () => {
      game = await bringOneGameIn(legacyDayPayload());
    });

    it("keeps the first release date", () => {
      expect(game.releaseDate).toEqual(utcMidnight("2026-11-13"));
    });

    it("leaves the precision unknown", () => {
      expect(game.releaseDatePrecision).toBeNull();
    });

    it("leaves the game unchecked", () => {
      expect(game.releaseDateCheckedAt).toBeNull();
    });
  });

  describe("given a payload without release dates whose first release date has a time of day", () => {
    let game: StoredGame;

    beforeEach(async () => {
      game = await bringOneGameIn({
        ...legacyDayPayload(),
        first_release_date: games.day.first_release_date + SECONDS_IN_AN_HOUR,
      });
    });

    it("adds the game with the same UTC day at midnight", () => {
      expect(game.releaseDate).toEqual(utcMidnight("2026-11-13"));
    });

    it("leaves the game unchecked", () => {
      expect(game.releaseDateCheckedAt).toBeNull();
    });
  });

  describe("given release dates that cannot explain the first release date", () => {
    let game: StoredGame;

    beforeEach(async () => {
      game = await bringOneGameIn({
        ...igdbPayloadFrom(games.day),
        first_release_date: games.day.first_release_date + SECONDS_IN_A_DAY,
      });
    });

    it("keeps the first release date", () => {
      expect(game.releaseDate).toEqual(utcMidnight("2026-11-14"));
    });

    it("leaves the precision unknown and the game unchecked", () => {
      expect(game.releaseDatePrecision).toBeNull();
      expect(game.releaseDateCheckedAt).toBeNull();
    });
  });

  describe("given release dates that cannot explain a first release date with a time of day", () => {
    let game: StoredGame;

    beforeEach(async () => {
      game = await bringOneGameIn({
        ...igdbPayloadFrom(games.day),
        first_release_date: games.day.first_release_date + SECONDS_IN_AN_HOUR,
      });
    });

    it("adds the game with the same UTC day at midnight", () => {
      expect(game.releaseDate).toEqual(utcMidnight("2026-11-13"));
    });

    it("leaves the precision unknown and the game unchecked", () => {
      expect(game.releaseDatePrecision).toBeNull();
      expect(game.releaseDateCheckedAt).toBeNull();
    });
  });

  describe("given a release date in a format IGDB has not documented", () => {
    let game: StoredGame;

    beforeEach(async () => {
      game = await bringOneGameIn({
        ...igdbPayloadFrom(games.day),
        release_dates: [{ ...games.day.release_dates[0], date_format: 99 }],
      });
    });

    it("keeps the first release date", () => {
      expect(game.releaseDate).toEqual(utcMidnight("2026-11-13"));
    });

    it("leaves the precision unknown and the game unchecked", () => {
      expect(game.releaseDatePrecision).toBeNull();
      expect(game.releaseDateCheckedAt).toBeNull();
    });
  });

  describe("given the game is already stored with a checked date", () => {
    const storedReleaseDate = utcMidnight("2027-03-14");
    const storedCheckedAt = new Date("2026-11-01T08:00:00.000Z");
    let game: StoredGame;

    beforeEach(async () => {
      await createGame(db.prisma, {
        igdbId: games.year.id,
        slug: "already-stored",
        releaseDate: storedReleaseDate,
        releaseDatePrecision: "DAY",
        releaseDateCheckedAt: storedCheckedAt,
      });

      game = await bringOneGameIn(igdbPayloadFrom(games.year));
    });

    it("returns the stored release fields untouched", () => {
      expect(game).toMatchObject({
        releaseDate: storedReleaseDate,
        releaseDatePrecision: "DAY",
        releaseDateCheckedAt: storedCheckedAt,
      });
    });

    it("leaves the stored row as it was", async () => {
      const row = await db.prisma.game.findUniqueOrThrow({
        where: { igdbId: games.year.id },
      });

      expect(row).toMatchObject({
        releaseDate: storedReleaseDate,
        releaseDatePrecision: "DAY",
        releaseDateCheckedAt: storedCheckedAt,
      });
    });
  });

  describe("given payloads that carry genres and themes", () => {
    const ADVENTURE = { id: 31, name: "Adventure", slug: "adventure" };
    const HORROR = { id: 19, name: "Horror", slug: "horror" };

    const linkedNames = async (igdbId: number) => {
      const game = await db.prisma.game.findUniqueOrThrow({
        where: { igdbId },
        include: { genres: { include: { genre: true } }, themes: true },
      });
      return {
        genres: game.genres.map(({ genre }) => genre.name),
        themeCount: game.themes.length,
        categoriesFetchedAt: game.categoriesFetchedAt,
      };
    };

    it("stores them for a new game and returns the game already marked", async () => {
      const games = await bringGamesIn([
        payload(1, { genres: [ADVENTURE], themes: [HORROR] }),
      ]);

      expect(await linkedNames(1)).toEqual({
        genres: ["Adventure"],
        themeCount: 1,
        categoriesFetchedAt: expect.any(Date),
      });
      expect(games.get(1)?.categoriesFetchedAt).toEqual(expect.any(Date));
    });

    it("treats empty lists as checked with none", async () => {
      await bringGamesIn([payload(2, { genres: [], themes: [] })]);

      expect((await linkedNames(2)).categoriesFetchedAt).toEqual(
        expect.any(Date)
      );
    });

    it("stores them for an existing game whose categories were never fetched", async () => {
      await createGame(db.prisma, { igdbId: 3, slug: "game-3" });

      await bringGamesIn([payload(3, { genres: [ADVENTURE] })]);

      expect(await linkedNames(3)).toMatchObject({ genres: ["Adventure"] });
    });

    it("leaves the categories unfetched when the payload did not ask for them", async () => {
      await bringGamesIn([payload(4)]);

      expect((await linkedNames(4)).categoriesFetchedAt).toBeNull();
    });

    it("leaves a game whose categories were already fetched alone", async () => {
      const fetchedAt = new Date("2026-01-01T00:00:00.000Z");
      await createGame(db.prisma, {
        igdbId: 5,
        slug: "game-5",
        categoriesFetchedAt: fetchedAt,
      });

      await bringGamesIn([payload(5, { genres: [ADVENTURE] })]);

      expect(await linkedNames(5)).toEqual({
        genres: [],
        themeCount: 0,
        categoriesFetchedAt: fetchedAt,
      });
    });
  });
});
