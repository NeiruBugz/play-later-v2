/**
 * Spec 032 §2.7 AC2 and AC3: a game the person adds is judged by the genres and
 * themes IGDB lists for it. IGDB is the only source of categories here.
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

import { resolveHomeSuggestions } from "@/entities/suggestion/api/resolve-home-suggestions.server";
import { addGameWorker } from "@/features/add-game/api/add-game.worker";
import { igdbFetch } from "@/shared/api/igdb/fetch";

import { createUser } from "../../factories/index.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";
import { installFakeIgdb } from "../../support/fake-igdb.ts";
import { seedLibraryGame } from "./seed.ts";

vi.mock("@/shared/api/igdb/fetch", () => ({ igdbFetch: vi.fn() }));

const igdb = installFakeIgdb(vi.mocked(igdbFetch));

let db: IsolatedDatabase;
let aliceId: string;

beforeAll(async () => {
  db = await setupIsolatedDatabase("suggestion-category-sourced-taste");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

const NEXT_DAY = "2026-12-18";
const RELEASED_2020_01_01 = 1_577_836_800;
const IGDB_HORROR_THEME = { id: 19, name: "Horror", slug: "horror" };

const igdbGame = (id: number, name: string, extra: object = {}) => ({
  id,
  name,
  slug: name.toLowerCase().replaceAll(" ", "-"),
  first_release_date: RELEASED_2020_01_01,
  release_dates: [
    {
      id,
      date: RELEASED_2020_01_01,
      date_format: 0,
      y: 2020,
      m: 1,
      human: "Jan 01, 2020",
    },
  ],
  ...extra,
});

const HORROR_GAME_IGDB_ID = 300;
const UNCATEGORISED_GAME_IGDB_ID = 301;

const elements = {
  storedGame: (igdbId: number) =>
    db.prisma.game.findUniqueOrThrow({ where: { igdbId } }),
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
  addGame: (igdbId: number) => addGameWorker(aliceId, { igdbId }),
  openHomeTheNextDay: () => resolveHomeSuggestions(aliceId, NEXT_DAY),
};

describe("suggestions from the categories IGDB lists for an added game", () => {
  beforeEach(async () => {
    await db.prisma.libraryItem.deleteMany();
    await db.prisma.game.deleteMany();
    await db.prisma.user.deleteMany();
    aliceId = (await createUser(db.prisma)).id;
    await actions.rateHorrorGamesHighly();
    igdb.seedGame(
      igdbGame(HORROR_GAME_IGDB_ID, "Dread House", {
        themes: [IGDB_HORROR_THEME],
      })
    );
    igdb.seedGame(igdbGame(UNCATEGORISED_GAME_IGDB_ID, "Plain Walk"));
  });

  describe("given the person adds a released Horror game they own", () => {
    beforeEach(async () => {
      await actions.addGame(HORROR_GAME_IGDB_ID);
    });

    it("is the taste suggestion with Horror as the reason the next day", async () => {
      expect(await actions.openHomeTheNextDay()).toMatchObject([
        {
          kind: "TASTE",
          game: { title: "Dread House" },
          reason: { kind: "TASTE", categoryName: "Horror" },
        },
      ]);
    });
  });

  describe("given the person adds a game IGDB lists with no genres or themes", () => {
    beforeEach(async () => {
      await actions.addGame(UNCATEGORISED_GAME_IGDB_ID);
    });

    it("marks it as checked, so IGDB is not asked again", async () => {
      expect(
        (await elements.storedGame(UNCATEGORISED_GAME_IGDB_ID))
          .categoriesFetchedAt
      ).not.toBeNull();
    });

    it("is not suggested, however highly the person rates Horror", async () => {
      expect(await actions.openHomeTheNextDay()).toEqual([]);
    });

    describe("and also adds a Horror game", () => {
      beforeEach(async () => {
        await actions.addGame(HORROR_GAME_IGDB_ID);
      });

      it("suggests only the Horror game", async () => {
        expect(await actions.openHomeTheNextDay()).toMatchObject([
          { game: { title: "Dread House" } },
        ]);
      });
    });
  });
});
