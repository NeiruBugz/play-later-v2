/**
 * The web "add to library" path and the background sync map a Steam app to an
 * IGDB game with the same rule: the main game wins over its DLC and
 * expansions, then the lowest IGDB id, whatever order IGDB answers in.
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

import { importGameToLibraryWorker } from "@/features/steam-import/api/import-game-to-library.worker";
import { drainInlineSyncQueue } from "@/features/storefront-sync/api/inline-queue";
import { startSteamSyncWorker } from "@/features/storefront-sync/api/start-sync.worker";
import { igdbFetch } from "@/shared/api/igdb/fetch";

import { createUser } from "../factories/index.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../setup/isolated-db.ts";
import { installFakeIgdb } from "../support/fake-igdb.ts";
import { STEAM_ID_64, stubSteam } from "./storefront-sync/stubs.ts";

vi.hoisted(() => {
  process.env.STOREFRONT_SYNC_QUEUE = "inline";
});

vi.mock("@/shared/api/igdb/fetch", () => ({ igdbFetch: vi.fn() }));

const igdb = installFakeIgdb(vi.mocked(igdbFetch));

const STEAM_APP_ID = "620";
const MAIN_GAME_TYPE = 0;
const DLC_GAME_TYPE = 1;
const LOWEST_ID_DLC = {
  id: 100,
  slug: "portal-2-dlc",
  game_type: DLC_GAME_TYPE,
};
const MAIN_GAME = { id: 200, slug: "portal-2", game_type: MAIN_GAME_TYPE };
const HIGHER_ID_MAIN_GAME = {
  id: 300,
  slug: "portal-2-remaster",
  game_type: MAIN_GAME_TYPE,
};

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("steam-match-agreement");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

async function emptyTheDatabase() {
  await db.prisma.libraryItem.deleteMany();
  await db.prisma.importJob.deleteMany();
  await db.prisma.importedGame.deleteMany();
  await db.prisma.game.deleteMany();
  await db.prisma.user.deleteMany();
}

beforeEach(emptyTheDatabase);

afterEach(async () => {
  await drainInlineSyncQueue();
  vi.unstubAllGlobals();
});

function igdbKnowsSteamApp(
  ...games: { id: number; slug: string; game_type: number }[]
) {
  for (const game of games) {
    igdb.seedSteamGame(STEAM_APP_ID, { ...game, name: game.slug });
  }
}

const actions = {
  addThroughTheWebPath: async () => {
    const user = await createUser(db.prisma);
    const importedGame = await db.prisma.importedGame.create({
      data: {
        userId: user.id,
        storefront: "STEAM",
        storefrontGameId: STEAM_APP_ID,
        name: "Portal 2",
      },
    });
    const { gameId } = await importGameToLibraryWorker(user.id, {
      importedGameId: importedGame.id,
      status: "WANT",
    });
    return db.prisma.game.findUniqueOrThrow({ where: { id: gameId } });
  },
  lookUpThroughTheSync: async () => {
    const user = await createUser(db.prisma, { steamId64: STEAM_ID_64 });
    stubSteam([
      { appid: Number(STEAM_APP_ID), name: "Portal 2", playtime_forever: 0 },
    ]);
    await startSteamSyncWorker(user.id, { addAllToLibrary: false });
    await drainInlineSyncQueue();
    const importedGame = await db.prisma.importedGame.findFirstOrThrow({
      where: { userId: user.id, storefrontGameId: STEAM_APP_ID },
      include: { game: true },
    });
    return importedGame.game;
  },
};

describe("a Steam app that IGDB links to several games", () => {
  describe.each([
    ["a DLC with the lowest id answered first", [LOWEST_ID_DLC, MAIN_GAME]],
    ["the main game answered last", [MAIN_GAME, LOWEST_ID_DLC]],
    [
      "two main games, the higher id answered first",
      [HIGHER_ID_MAIN_GAME, MAIN_GAME],
    ],
  ])("given IGDB answers with %s", (_label, answeredInOrder) => {
    beforeEach(() => {
      igdbKnowsSteamApp(...answeredInOrder);
    });

    it("maps the app to the same game on the web path and in the sync", async () => {
      const foundBySync = await actions.lookUpThroughTheSync();
      await emptyTheDatabase();
      const addedOnTheWeb = await actions.addThroughTheWebPath();

      expect(addedOnTheWeb.igdbId).toBe(foundBySync?.igdbId);
      expect(addedOnTheWeb.igdbId).toBe(MAIN_GAME.id);
    });
  });

  describe("given the web path adds the game", () => {
    beforeEach(async () => {
      igdbKnowsSteamApp(MAIN_GAME);
    });

    it("records the Steam app id on the game, so the next sync finds it without IGDB", async () => {
      const game = await actions.addThroughTheWebPath();

      expect(game.steamAppId).toBe(Number(STEAM_APP_ID));
    });
  });
});
