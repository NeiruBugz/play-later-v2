/**
 * @spec: 032-suggestions-from-owned-backlog
 * @regression
 *
 * Functional spec 2.4: the section needs a taste or followed-person lead. A
 * short game never stands alone, and a person who has nothing to go on sees
 * nothing at all.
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

import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";
import {
  actions,
  clock,
  createLibraryGame,
  createPerson,
  horror,
  kindsOf,
  rateGames,
  titlesOf,
  TODAY,
  tomorrow,
  visit,
  wipeAllTables,
} from "./support.ts";

let db: IsolatedDatabase;
let viewerId: string;

beforeAll(async () => {
  db = await setupIsolatedDatabase("s032-when-the-section-appears");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

beforeEach(async () => {
  clock.freeze();
  clock.at(TODAY);
  await wipeAllTables(db);
  viewerId = (await createPerson(db.prisma)).id;
});

afterEach(() => {
  clock.release();
});

describe("when the section appears", () => {
  describe("given a new person who has rated no games and follows no one", () => {
    it("has no suggestions", async () => {
      expect(await visit(viewerId, TODAY)).toEqual([]);
    });
  });

  describe("given a person with no taste or followed-person suggestion but a short game in the backlog", () => {
    beforeEach(async () => {
      await createLibraryGame(db.prisma, viewerId, {
        title: "Short Walk",
        hoursToCredits: 3,
      });
    });

    it("has no suggestions, so there is no section", async () => {
      expect(await visit(viewerId, TODAY)).toEqual([]);
    });
  });

  describe("given a person whose backlog is empty", () => {
    beforeEach(async () => {
      await rateGames(db.prisma, viewerId, horror, [4, 4.5, 5]);
    });

    it("has no suggestions", async () => {
      expect(await visit(viewerId, TODAY)).toEqual([]);
    });
  });

  describe("given two horror games rated 5 stars and an owned, released Want horror game, and no section yet", () => {
    let thirdHorrorGame: Awaited<ReturnType<typeof createLibraryGame>>;

    beforeEach(async () => {
      await rateGames(db.prisma, viewerId, horror, [5, 5]);
      thirdHorrorGame = await createLibraryGame(db.prisma, viewerId, {
        title: "Amnesia",
        ...horror,
        status: "DONE",
      });
      await createLibraryGame(db.prisma, viewerId, {
        title: "Signalis",
        ...horror,
      });
      expect(await visit(viewerId, TODAY)).toEqual([]);
    });

    describe("when they rate a third horror game 4.5 stars and open Home the next day", () => {
      beforeEach(async () => {
        await actions.rate(viewerId, thirdHorrorGame.item.id, 4.5);
      });

      it("shows the section with a Horror taste suggestion", async () => {
        const suggestions = await visit(viewerId, tomorrow);

        expect(titlesOf(suggestions)).toEqual(["Signalis"]);
        expect(kindsOf(suggestions)).toEqual(["TASTE"]);
        expect(suggestions[0]?.reason).toEqual({
          kind: "TASTE",
          categoryName: "Horror",
        });
      });
    });
  });
});
