/**
 * Spec 032 §2.7 AC1: a game brought in by "Also add all games" whose page was
 * never opened is the taste suggestion, straight after the sync.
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

import { resolveHomeSuggestions } from "@/entities/suggestion/api/resolve-home-suggestions.server";
import { drainInlineSyncQueue } from "@/features/storefront-sync/api/inline-queue";
import { startSteamSyncWorker } from "@/features/storefront-sync/api/start-sync.worker";
import { igdbFetch } from "@/shared/api/igdb/fetch";

import { createUser } from "../../factories/index.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";
import { installFakeIgdb } from "../../support/fake-igdb.ts";
import { seedLibraryGame } from "../suggestion/seed.ts";
import { STEAM_ID_64, stubSteam } from "./stubs.ts";

vi.hoisted(() => {
  process.env.STOREFRONT_SYNC_QUEUE = "inline";
});

vi.mock("@/shared/api/igdb/fetch", () => ({ igdbFetch: vi.fn() }));

const igdb = installFakeIgdb(vi.mocked(igdbFetch));

let db: IsolatedDatabase;
let aliceId: string;

beforeAll(async () => {
  db = await setupIsolatedDatabase("storefront-sync-suggestion");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

afterEach(async () => {
  await drainInlineSyncQueue();
  vi.unstubAllGlobals();
});

const TODAY = "2026-12-17";
const RELEASED_2020_01_01 = 1_577_836_800;
const IGDB_HORROR_THEME = { id: 19, name: "Horror", slug: "horror" };
const IGDB_SHOOTER_GENRE = { id: 5, name: "Shooter", slug: "shooter" };
const DREAD_HOUSE_STEAM_APP_ID = 20;

const releasedOn2020Jan1 = {
  first_release_date: RELEASED_2020_01_01,
  release_dates: [
    {
      id: 1,
      date: RELEASED_2020_01_01,
      date_format: 0,
      y: 2020,
      m: 1,
      human: "Jan 01, 2020",
    },
  ],
};

const syncedHorrorGame = {
  id: 200,
  name: "Dread House",
  slug: "dread-house",
  game_type: 0,
  ...releasedOn2020Jan1,
  themes: [IGDB_HORROR_THEME],
};

const actions = {
  rateHorrorGamesHighly: async () => {
    const horror = await db.prisma.theme.upsert({
      where: { igdbId: IGDB_HORROR_THEME.id },
      update: {},
      create: {
        igdbId: IGDB_HORROR_THEME.id,
        name: IGDB_HORROR_THEME.name,
        slug: IGDB_HORROR_THEME.slug,
      },
    });
    for (const rating of [8, 9, 10]) {
      await seedLibraryGame(db.prisma, {
        userId: aliceId,
        themeIds: [horror.id],
        libraryItem: { status: "DONE", rating },
      });
    }
  },
  syncAddingEverything: async () => {
    await startSteamSyncWorker(aliceId, { addAllToLibrary: true });
    await drainInlineSyncQueue();
  },
  openHome: () => resolveHomeSuggestions(aliceId, TODAY),
};

describe("a game the Steam sync added to the library", () => {
  beforeEach(async () => {
    await db.prisma.importJob.deleteMany();
    await db.prisma.importedGame.deleteMany();
    await db.prisma.game.deleteMany();
    await db.prisma.user.deleteMany();
    aliceId = (await createUser(db.prisma, { steamId64: STEAM_ID_64 })).id;
  });

  describe("given IGDB lists it as a Horror game and the person rates Horror highly", () => {
    beforeEach(async () => {
      await actions.rateHorrorGamesHighly();
      igdb.seedSteamGame(String(DREAD_HOUSE_STEAM_APP_ID), syncedHorrorGame);
      stubSteam([
        {
          appid: DREAD_HOUSE_STEAM_APP_ID,
          name: "Dread House",
          playtime_forever: 0,
        },
      ]);
      await actions.syncAddingEverything();
    });

    it("is the taste suggestion with Horror as the reason, with no page opened", async () => {
      const suggestions = await actions.openHome();

      expect(suggestions).toMatchObject([
        {
          kind: "TASTE",
          game: { title: "Dread House", slug: "dread-house" },
          reason: { kind: "TASTE", categoryName: "Horror" },
        },
      ]);
      expect(igdb.requests.map(({ resource }) => resource)).toEqual([
        "/external_games",
      ]);
    });
  });

  describe("given IGDB lists it with a genre the person does not rate highly", () => {
    beforeEach(async () => {
      await actions.rateHorrorGamesHighly();
      igdb.seedSteamGame(String(DREAD_HOUSE_STEAM_APP_ID), {
        ...syncedHorrorGame,
        themes: [],
        genres: [IGDB_SHOOTER_GENRE],
      });
      stubSteam([
        {
          appid: DREAD_HOUSE_STEAM_APP_ID,
          name: "Dread House",
          playtime_forever: 0,
        },
      ]);
      await actions.syncAddingEverything();
    });

    it("is not suggested", async () => {
      expect(await actions.openHome()).toEqual([]);
    });
  });
});
