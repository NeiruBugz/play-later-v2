import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  bringSteamGameIn,
  bringSteamGamesIn,
} from "@/entities/game/api/bring-games-in.server";
import { igdbFetch } from "@/shared/api/igdb/fetch";

import { createGame } from "../factories/index.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../setup/isolated-db.ts";
import { installFakeIgdb } from "../support/fake-igdb.ts";

vi.mock("@/shared/api/igdb/fetch", () => ({ igdbFetch: vi.fn() }));

const igdb = installFakeIgdb(vi.mocked(igdbFetch));

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("bring-steam-games-in");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

beforeEach(async () => {
  await db.prisma.game.deleteMany();
});

const portal = { id: 72, name: "Portal", slug: "portal", game_type: 0 };
const halfLife = { id: 73, name: "Half-Life", slug: "half-life", game_type: 0 };

describe(bringSteamGamesIn, () => {
  describe("given IGDB knows two of three Steam apps", () => {
    beforeEach(() => {
      igdb.seedSteamGame("400", portal);
      igdb.seedSteamGame("70", halfLife);
    });

    it("asks IGDB once and returns the games it placed by Steam app id", async () => {
      const games = await bringSteamGamesIn(["400", "70", "999"]);

      expect(igdb.steamAppIdsRequested()).toEqual([["400", "70", "999"]]);
      expect([...games.keys()].sort()).toEqual(["400", "70"]);
      expect(games.get("400")?.igdbId).toBe(portal.id);
    });

    it("records the Steam app id on each game", async () => {
      await bringSteamGamesIn(["400", "70"]);

      expect(
        (
          await db.prisma.game.findMany({
            orderBy: { igdbId: "asc" },
            select: { igdbId: true, steamAppId: true },
          })
        ).map((game) => [game.igdbId, game.steamAppId])
      ).toEqual([
        [portal.id, 400],
        [halfLife.id, 70],
      ]);
    });

    it("leaves the games unenriched, to be enriched when first opened", async () => {
      await bringSteamGamesIn(["400", "70"]);

      expect(igdb.requestsTo("/game_time_to_beats")).toEqual([]);
      expect(
        await db.prisma.game.count({ where: { timesToBeatFetchedAt: null } })
      ).toBe(2);
    });
  });

  describe("given a game that already carries a Steam app id", () => {
    it("keeps the Steam app id it has", async () => {
      igdb.seedSteamGame("400", portal);
      await createGame(db.prisma, {
        igdbId: portal.id,
        slug: portal.slug,
        steamAppId: 12,
      });

      await bringSteamGamesIn(["400"]);

      expect(
        (
          await db.prisma.game.findUniqueOrThrow({
            where: { igdbId: portal.id },
          })
        ).steamAppId
      ).toBe(12);
    });
  });

  describe("given no Steam apps", () => {
    it("asks IGDB nothing", async () => {
      expect(await bringSteamGamesIn([])).toEqual(new Map());
      expect(igdb.requests).toEqual([]);
    });
  });
});

describe(bringSteamGameIn, () => {
  describe("given IGDB places the Steam app", () => {
    beforeEach(() => {
      igdb.seedSteamGame("400", portal);
      igdb.seedTimesToBeat(portal.id, { hastily: 14_400 });
    });

    it("returns the game enriched, because a person is waiting on it", async () => {
      const game = await bringSteamGameIn("400");

      expect(game).toMatchObject({
        igdbId: portal.id,
        timeToCreditsSeconds: 14_400,
      });
    });
  });

  describe("given IGDB cannot place the Steam app", () => {
    it("returns null", async () => {
      expect(await bringSteamGameIn("999")).toBeNull();
    });
  });
});
