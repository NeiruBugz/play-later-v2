/**
 * @spec: 032-suggestions-from-owned-backlog
 * @regression
 *
 * Functional spec 2.7: SavePoint knows every game's genres and themes, however
 * the game reached the library, so a taste suggestion works on games the
 * person never opened. IGDB is the in-memory fake at the fetch seam; the Steam
 * sync, the add-game worker and the Home suggestions worker are the real ones.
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

import { addGameWorker } from "@/features/add-game/api/add-game.worker";
import { drainInlineSyncQueue } from "@/features/storefront-sync/api/inline-queue";
import { startSteamSyncWorker } from "@/features/storefront-sync/api/start-sync.worker";
import { igdbFetch } from "@/shared/api/igdb/fetch";

import { createUser } from "../../factories/index.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";
import { installFakeIgdb } from "../../support/fake-igdb.ts";
import { STEAM_ID_64, stubSteam } from "../storefront-sync/stubs.ts";
import {
  actions,
  addDays,
  clock,
  createPublicPerson,
  followeeMovesGame,
  horror,
  kindsOf,
  rateGames,
  titlesOf,
  TODAY,
  tomorrow,
  visit,
  wipeAllTables,
} from "./support.ts";

vi.hoisted(() => {
  process.env.STOREFRONT_SYNC_QUEUE = "inline";
});

vi.mock("@/shared/api/igdb/fetch", () => ({ igdbFetch: vi.fn() }));

const igdb = installFakeIgdb(vi.mocked(igdbFetch));

const HORROR_THEME = { id: 19, name: "Horror", slug: "horror" };
const RELEASED_IN_2020 = Date.UTC(2020, 0, 1) / 1000;

const igdbGame = (
  id: number,
  name: string,
  categories: { genres?: unknown[]; themes?: unknown[] } = {}
) => ({
  id,
  name,
  slug: name.toLowerCase().replaceAll(" ", "-"),
  first_release_date: RELEASED_IN_2020,
  game_type: 0,
  ...categories,
});

let db: IsolatedDatabase;
let viewerId: string;

beforeAll(async () => {
  db = await setupIsolatedDatabase("s032-genres-are-known");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

beforeEach(async () => {
  clock.freeze();
  clock.at(TODAY);
  await wipeAllTables(db);
  viewerId = (await createUser(db.prisma, { steamId64: STEAM_ID_64 })).id;
  await rateGames(db.prisma, viewerId, horror, [4, 4.5, 5]);
});

afterEach(async () => {
  await drainInlineSyncQueue();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clock.release();
});

const actionsOnWorld = {
  syncSteamLibraryAddingEverything: async () => {
    await startSteamSyncWorker(viewerId, { addAllToLibrary: true });
    await drainInlineSyncQueue();
  },
};

describe("a game added by the Steam sync's Also add all games, never opened", () => {
  describe("given the person rates Horror highly and the sync adds a Horror game from IGDB", () => {
    beforeEach(async () => {
      igdb.seedSteamGame(
        "4242",
        igdbGame(9001, "Sync Scare", { themes: [HORROR_THEME] })
      );
      stubSteam([{ appid: 4242, name: "Sync Scare", playtime_forever: 0 }]);
      await actionsOnWorld.syncSteamLibraryAddingEverything();
    });

    it("has put the game in the library as Want, without anyone opening its page", async () => {
      const entry = await db.prisma.libraryItem.findFirstOrThrow({
        where: { userId: viewerId, game: { title: "Sync Scare" } },
      });

      expect(entry.status).toBe("WANT");
    });

    it("suggests that game as the taste suggestion, rating Horror highly", async () => {
      const suggestions = await visit(viewerId, TODAY);

      expect(suggestions).toHaveLength(1);
      expect(suggestions[0]).toMatchObject({
        kind: "TASTE",
        game: { title: "Sync Scare" },
        reason: { kind: "TASTE", categoryName: "Horror" },
      });
    });
  });
});

describe("a released game the person adds", () => {
  describe("given the person rates Horror highly and has no horror game in the backlog", () => {
    beforeEach(async () => {
      igdb.seedGame(igdbGame(9100, "Fresh Fear", { themes: [HORROR_THEME] }));
      expect(await visit(viewerId, TODAY)).toEqual([]);
    });

    describe("when they add a released horror game they own and open Home the next day", () => {
      it("suggests the new game as the taste suggestion", async () => {
        await addGameWorker(viewerId, { igdbId: 9100 });

        const suggestions = await visit(viewerId, tomorrow);

        expect(suggestions).toHaveLength(1);
        expect(suggestions[0]).toMatchObject({
          kind: "TASTE",
          game: { title: "Fresh Fear" },
          reason: { categoryName: "Horror" },
        });
      });
    });
  });
});

describe("a game the catalogue lists with no genres", () => {
  describe("given the person rates Horror highly and the only backlog game has no genres", () => {
    beforeEach(async () => {
      igdb.seedGame(igdbGame(9200, "Plain Game"));
      await addGameWorker(viewerId, { igdbId: 9200 });
    });

    it("is never suggested for rating a genre highly", async () => {
      const suggestions = await visit(viewerId, TODAY);

      expect(kindsOf(suggestions)).not.toContain("TASTE");
    });

    describe("and a followed person is playing it", () => {
      it("is still suggested, for the followed person", async () => {
        const alex = await createPublicPerson(db.prisma, "Alex");
        await actions.follow(viewerId, alex.id);
        const game = await db.prisma.game.findFirstOrThrow({
          where: { title: "Plain Game" },
        });
        await followeeMovesGame(
          db.prisma,
          alex,
          game.id,
          addDays(TODAY, -5),
          "PLAYING"
        );

        const suggestions = await visit(viewerId, TODAY);

        expect(titlesOf(suggestions)).toEqual(["Plain Game"]);
        expect(suggestions[0]?.reason).toMatchObject({
          kind: "FOLLOWED",
          personName: "Alex",
        });
      });
    });
  });
});
