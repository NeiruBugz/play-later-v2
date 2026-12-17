/**
 * Spec 032: the Steam bulk sync stores genres and themes from the same single
 * `/external_games` answer, with no extra IGDB request.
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

import { bringGamesIn } from "@/entities/game/api/bring-games-in.server";
import { drainInlineSyncQueue } from "@/features/storefront-sync/api/inline-queue";
import { startSteamSyncWorker } from "@/features/storefront-sync/api/start-sync.worker";
import { igdbFetch } from "@/shared/api/igdb/fetch";

import { createGame, createUser } from "../../factories/index.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";
import { installFakeIgdb } from "../../support/fake-igdb.ts";
import { STEAM_ID_64, stubSteam } from "./stubs.ts";

vi.hoisted(() => {
  process.env.STOREFRONT_SYNC_QUEUE = "inline";
});

vi.mock("@/shared/api/igdb/fetch", () => ({ igdbFetch: vi.fn() }));

const igdb = installFakeIgdb(vi.mocked(igdbFetch));

let db: IsolatedDatabase;
let aliceId: string;

beforeAll(async () => {
  db = await setupIsolatedDatabase("storefront-sync-categories");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

beforeEach(async () => {
  await db.prisma.importJob.deleteMany();
  await db.prisma.importedGame.deleteMany();
  await db.prisma.game.deleteMany();
  await db.prisma.user.deleteMany();
  aliceId = (await createUser(db.prisma, { steamId64: STEAM_ID_64 })).id;
});

afterEach(async () => {
  await drainInlineSyncQueue();
  vi.unstubAllGlobals();
});

const shooter = { id: 5, name: "Shooter", slug: "shooter" };
const horror = { id: 19, name: "Horror", slug: "horror" };

const ownedGame = (appid: number, name: string) => ({
  appid,
  name,
  playtime_forever: 0,
});

const igdbGame = (id: number, name: string, extra: object = {}) => ({
  id,
  name,
  slug: name.toLowerCase(),
  game_type: 0,
  ...extra,
});

async function sync(): Promise<void> {
  await startSteamSyncWorker(aliceId, { addAllToLibrary: false });
  await drainInlineSyncQueue();
}

const elements = {
  gameWithIgdbId: (igdbId: number) =>
    db.prisma.game.findUniqueOrThrow({
      where: { igdbId },
      include: {
        genres: { include: { genre: true } },
        themes: { include: { theme: true } },
      },
    }),
};

describe("Steam bulk sync categories", () => {
  describe("given IGDB lists genres and themes for an owned game", () => {
    beforeEach(async () => {
      igdb.seedSteamGame(
        "10",
        igdbGame(100, "Portal", { genres: [shooter], themes: [horror] })
      );
      stubSteam([ownedGame(10, "Portal")]);
      await sync();
    });

    it("stores them and the marker", async () => {
      const game = await elements.gameWithIgdbId(100);
      expect(game.genres.map(({ genre }) => genre.slug)).toEqual(["shooter"]);
      expect(game.themes.map(({ theme }) => theme.slug)).toEqual(["horror"]);
      expect(game.categoriesFetchedAt).not.toBeNull();
    });

    it("asks IGDB for them in the one external_games request and nothing else", () => {
      expect(igdb.requests.map(({ resource }) => resource)).toEqual([
        "/external_games",
      ]);
      expect(igdb.requests[0]?.query).toContain("game.genres.id");
      expect(igdb.requests[0]?.query).toContain("game.themes.slug");
    });
  });

  describe("given IGDB lists a game with no genres or themes", () => {
    beforeEach(async () => {
      igdb.seedSteamGame("11", igdbGame(101, "Obscure"));
      stubSteam([ownedGame(11, "Obscure")]);
      await sync();
    });

    it("marks it checked with no categories", async () => {
      const game = await elements.gameWithIgdbId(101);
      expect(game.genres).toEqual([]);
      expect(game.themes).toEqual([]);
      expect(game.categoriesFetchedAt).not.toBeNull();
    });
  });

  describe("given the game was already checked", () => {
    let checkedAt: Date;
    beforeEach(async () => {
      checkedAt = new Date("2026-01-01T00:00:00Z");
      await createGame(db.prisma, {
        igdbId: 102,
        title: "Checked",
        slug: "checked",
        steamAppId: 12,
        categoriesFetchedAt: checkedAt,
      });
      igdb.seedSteamGame("12", igdbGame(102, "Checked", { genres: [shooter] }));
      stubSteam([ownedGame(12, "Checked")]);
      await sync();
    });

    it("does not rewrite it", async () => {
      const game = await elements.gameWithIgdbId(102);
      expect(game.genres).toEqual([]);
      expect(game.categoriesFetchedAt).toEqual(checkedAt);
    });
  });

  describe("given one malformed category in a chunk", () => {
    beforeEach(async () => {
      igdb.seedSteamGame(
        "13",
        igdbGame(103, "Broken", { genres: [{ id: "x" }] })
      );
      igdb.seedSteamGame("14", igdbGame(104, "Fine", { genres: [shooter] }));
      stubSteam([ownedGame(13, "Broken"), ownedGame(14, "Fine")]);
      await sync();
    });

    it("still brings both games in, leaving only the broken one unchecked", async () => {
      expect(
        (await elements.gameWithIgdbId(103)).categoriesFetchedAt
      ).toBeNull();
      expect(
        (await elements.gameWithIgdbId(104)).categoriesFetchedAt
      ).not.toBeNull();
    });
  });

  describe("given a caller that does not request categories", () => {
    it("leaves the marker null", async () => {
      await bringGamesIn([
        { id: 105, name: "Plain", slug: "plain", first_release_date: null },
      ]);
      const game = await elements.gameWithIgdbId(105);
      expect(game.categoriesFetchedAt).toBeNull();
      expect(game.genres).toEqual([]);
    });
  });
});
