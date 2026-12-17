/**
 * @spec: 032-suggestions-from-owned-backlog
 * @regression
 *
 * Functional spec 2.6, the server side of "what the person can do with a
 * suggestion": Put in Up Next, Start playing (with its Undo) and Not now
 * (hidden for 14 days, with its Undo). Every action is the same worker the app
 * calls elsewhere, and the result is read back from Home's own data and the
 * library, never from the suggestion tables.
 */

import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

import { getLibrary } from "@/entities/library-item/api/get-library.server";
import { getDashboardPageDataWorker } from "@/features/dashboard/api/get-dashboard-page-data.worker";
import { ConflictError } from "@/shared/lib/errors";

import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";
import {
  actions,
  addDays,
  clock,
  createLibraryGame,
  createPerson,
  horror,
  kindsOf,
  rateGames,
  tasteTitle,
  titlesOf,
  TODAY,
  visit,
  wipeAllTables,
  type LibraryGameSpec,
} from "./support.ts";

let db: IsolatedDatabase;
let viewerId: string;

beforeAll(async () => {
  db = await setupIsolatedDatabase("s032-acting-on-a-suggestion");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

beforeEach(async () => {
  clock.freeze();
  clock.at(TODAY);
  await wipeAllTables(db);
  viewerId = (await createPerson(db.prisma)).id;
  await rateGames(db.prisma, viewerId, horror, [4, 4.5, 5]);
});

afterEach(() => {
  clock.release();
});

const elements = {
  upNextTitles: async () =>
    (await getDashboardPageDataWorker(viewerId)).upNextQueue.map(
      ({ game }) => game.title
    ),
  playingTitles: async () =>
    (await getDashboardPageDataWorker(viewerId)).playing.map(
      ({ game }) => game.title
    ),
  libraryRow: (itemId: number) =>
    db.prisma.libraryItem.findUniqueOrThrow({ where: { id: itemId } }),
  libraryEntryOf: async (title: string) =>
    (await getLibrary(viewerId, {})).items.find(
      ({ game }) => game.title === title
    ),
};

const actionsOnWorld = {
  backlogGame: (title: string, extra: Partial<LibraryGameSpec> = {}) =>
    createLibraryGame(db.prisma, viewerId, { title, ...extra }),
  queueOtherGames: async (count: number) => {
    for (let index = 1; index <= count; index += 1) {
      const { item } = await actionsOnWorld.backlogGame(`Queued ${index}`);
      await actions.putInUpNext(viewerId, item.id);
    }
  },
  playOtherGames: async (count: number) => {
    for (let index = 1; index <= count; index += 1) {
      const { item } = await actionsOnWorld.backlogGame(`Playing ${index}`);
      await actions.startPlaying(viewerId, item.id);
    }
  },
};

describe("Put in Up Next", () => {
  describe("given Up Next holds 3 games and a taste suggestion", () => {
    let suggested: Awaited<ReturnType<typeof createLibraryGame>>;

    beforeEach(async () => {
      await actionsOnWorld.queueOtherGames(3);
      suggested = await actionsOnWorld.backlogGame("Signalis", { ...horror });
      expect(titlesOf(await visit(viewerId, TODAY))).toEqual(["Signalis"]);
    });

    describe("when the person puts the suggestion in Up Next", () => {
      beforeEach(async () => {
        await actions.putInUpNext(viewerId, suggested.item.id);
      });

      it("puts the game fourth on the Up Next shelf", async () => {
        expect(await elements.upNextTitles()).toEqual([
          "Queued 1",
          "Queued 2",
          "Queued 3",
          "Signalis",
        ]);
      });

      it("takes the game out of the suggestions", async () => {
        expect(titlesOf(await visit(viewerId, TODAY, 21))).toEqual([]);
      });
    });
  });

  describe("given Up Next already holds 5 games", () => {
    let suggested: Awaited<ReturnType<typeof createLibraryGame>>;

    beforeEach(async () => {
      await actionsOnWorld.queueOtherGames(5);
      suggested = await actionsOnWorld.backlogGame("Signalis", { ...horror });
      expect(titlesOf(await visit(viewerId, TODAY))).toEqual(["Signalis"]);
    });

    describe("when the person puts the suggestion in Up Next", () => {
      it("does not add the game, and the suggestion stays", async () => {
        const attempt = actions.putInUpNext(viewerId, suggested.item.id);

        await expect(attempt).rejects.toBeInstanceOf(ConflictError);
        await expect(attempt).rejects.toMatchObject({
          context: { code: "UP_NEXT_FULL" },
        });
        expect(await elements.upNextTitles()).toHaveLength(5);
        expect(await elements.upNextTitles()).not.toContain("Signalis");
        expect(titlesOf(await visit(viewerId, TODAY, 21))).toEqual([
          "Signalis",
        ]);
      });
    });
  });
});

describe("Start playing", () => {
  describe("given a taste suggestion and another game waiting to replace it", () => {
    let suggested: Awaited<ReturnType<typeof createLibraryGame>>;
    let morning: Awaited<ReturnType<typeof visit>>;

    beforeEach(async () => {
      suggested = await actionsOnWorld.backlogGame("Signalis", { ...horror });
      await actionsOnWorld.backlogGame("Amnesia", { ...horror });
      morning = await visit(viewerId, TODAY, 8);
    });

    describe("when the person starts the suggested game", () => {
      beforeEach(async () => {
        await actions.startPlaying(viewerId, suggested.item.id);
      });

      it("makes the game Playing, where Playing games appear on Home", async () => {
        expect(await elements.playingTitles()).toEqual(["Signalis"]);
      });

      it("takes the game out of the suggestions", async () => {
        expect(titlesOf(await visit(viewerId, TODAY, 21))).not.toContain(
          "Signalis"
        );
      });
    });

    describe("when the person starts it and then taps Undo", () => {
      beforeEach(async () => {
        const { undo } = await actions.startPlaying(
          viewerId,
          suggested.item.id
        );
        expect(tasteTitle(await visit(viewerId, TODAY, 12))).toBe("Amnesia");
        await actions.undoStatusChange(viewerId, suggested.item.id, undo);
      });

      it("makes the game Want again", async () => {
        expect((await elements.libraryEntryOf("Signalis"))?.status).toBe(
          "WANT"
        );
        expect(await elements.playingTitles()).toEqual([]);
      });

      it("puts the game back in its old place and sends the replacement away", async () => {
        expect(await visit(viewerId, TODAY, 21)).toEqual(morning);
      });
    });
  });

  describe("given 3 games are already Playing", () => {
    describe("when the person starts a suggested game", () => {
      it("becomes Playing with no limit and no extra step", async () => {
        await actionsOnWorld.playOtherGames(3);
        const { item } = await actionsOnWorld.backlogGame("Signalis", {
          ...horror,
        });
        await visit(viewerId, TODAY);

        const started = await actions.startPlaying(viewerId, item.id);

        expect(started.status).toBe("PLAYING");
        expect(await elements.playingTitles()).toHaveLength(4);
      });
    });
  });
});

describe("Not now", () => {
  describe("given two games qualify for taste and the first is suggested", () => {
    let suggested: Awaited<ReturnType<typeof createLibraryGame>>;
    let morning: Awaited<ReturnType<typeof visit>>;

    beforeEach(async () => {
      suggested = await actionsOnWorld.backlogGame("Signalis", { ...horror });
      await actionsOnWorld.backlogGame("Amnesia", { ...horror });
      morning = await visit(viewerId, TODAY, 8);
    });

    describe("when the person taps Not now on it", () => {
      let libraryRowBefore: Awaited<ReturnType<typeof elements.libraryRow>>;

      beforeEach(async () => {
        libraryRowBefore = await elements.libraryRow(suggested.item.id);
        await actions.hideSuggestion(viewerId, suggested.item.id);
      });

      it("takes it out of the section at once, and the other game takes its place", async () => {
        expect(titlesOf(await visit(viewerId, TODAY, 12))).toEqual(["Amnesia"]);
      });

      it("changes nothing about the game in the library", async () => {
        expect(await elements.libraryRow(suggested.item.id)).toEqual(
          libraryRowBefore
        );
      });
    });

    describe("when the person taps Not now and then Undo", () => {
      it("puts the game back in its old place and sends the replacement away", async () => {
        await actions.hideSuggestion(viewerId, suggested.item.id);
        expect(titlesOf(await visit(viewerId, TODAY, 12))).toEqual(["Amnesia"]);

        await actions.unhideSuggestion(viewerId, suggested.item.id);

        expect(await visit(viewerId, TODAY, 21)).toEqual(morning);
      });
    });
  });

  describe("given the only taste or followed-person suggestion", () => {
    describe("when the person taps Not now on it", () => {
      it("leaves no section at all", async () => {
        const { item } = await actionsOnWorld.backlogGame("Signalis", {
          ...horror,
        });
        await actionsOnWorld.backlogGame("Short Walk", { hoursToCredits: 3 });
        expect(kindsOf(await visit(viewerId, TODAY, 8))).toEqual([
          "TASTE",
          "SHORT",
        ]);

        await actions.hideSuggestion(viewerId, item.id);

        expect(await visit(viewerId, TODAY, 21)).toEqual([]);
      });
    });
  });

  describe("given the person tapped Not now on the only taste-qualifying game", () => {
    it.each([
      [13, "is still hidden today", []],
      [14, "is suggested again today", ["Signalis"]],
    ])("%i days ago: it %s", async (daysAgo, _outcome, expectedTitles) => {
      const { item } = await actionsOnWorld.backlogGame("Signalis", {
        ...horror,
      });
      const hiddenOn = addDays(TODAY, -daysAgo);
      expect(titlesOf(await visit(viewerId, hiddenOn))).toEqual(["Signalis"]);
      await actions.hideSuggestion(viewerId, item.id);

      expect(titlesOf(await visit(viewerId, TODAY))).toEqual(expectedTitles);
    });
  });
});
