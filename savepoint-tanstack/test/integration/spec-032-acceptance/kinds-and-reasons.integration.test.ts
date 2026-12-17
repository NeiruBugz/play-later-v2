/**
 * @spec: 032-suggestions-from-owned-backlog
 * @regression
 *
 * Functional spec 2.3 (and the 2.1 "exactly three" criterion): the three kinds
 * of suggestion, why each game is suggested, and what a reason never gives
 * away. Every scenario is built with the real workers (rate, follow, start,
 * finish, evening length) and read through the Home suggestions worker, on a
 * faked calendar.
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
  addDays,
  clock,
  createLibraryGame,
  createPerson,
  createPublicPerson,
  followeeMovesGame,
  horror,
  kindsOf,
  platform,
  rateGames,
  shortTitle,
  titlesOf,
  TODAY,
  visit,
  wipeAllTables,
  type LibraryGameSpec,
} from "./support.ts";

let db: IsolatedDatabase;
let viewerId: string;

beforeAll(async () => {
  db = await setupIsolatedDatabase("s032-kinds-and-reasons");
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

const elements = {
  reasonKinds: (suggestions: Awaited<ReturnType<typeof visit>>) =>
    new Set(suggestions.map(({ reason }) => reason.kind)),
};

const actionsOnWorld = {
  backlogGame: (title: string, extra: Partial<LibraryGameSpec> = {}) =>
    createLibraryGame(db.prisma, viewerId, { title, ...extra }),
  alexFollowedAndPublic: async () => {
    const alex = await createPublicPerson(db.prisma, "Alex");
    await actions.follow(viewerId, alex.id);
    return alex;
  },
};

describe("taste: You rate {genre} games highly", () => {
  describe("given three horror games rated 4, 4.5 and 5 stars and one owned, released Want horror game outside Up Next", () => {
    beforeEach(async () => {
      await rateGames(db.prisma, viewerId, horror, [4, 4.5, 5]);
      await actionsOnWorld.backlogGame("Signalis", { ...horror });
    });

    it("suggests that game first, for rating Horror highly", async () => {
      const suggestions = await visit(viewerId, TODAY);

      expect(suggestions[0]).toMatchObject({
        kind: "TASTE",
        game: { title: "Signalis" },
        reason: { kind: "TASTE", categoryName: "Horror" },
      });
    });
  });

  describe("given exactly two horror games rated 5 stars each", () => {
    beforeEach(async () => {
      await rateGames(db.prisma, viewerId, horror, [5, 5]);
      await actionsOnWorld.backlogGame("Signalis", { ...horror });
    });

    it("gives no horror-based reason", async () => {
      const suggestions = await visit(viewerId, TODAY);

      expect(kindsOf(suggestions)).not.toContain("TASTE");
    });
  });

  describe("given three platform games rated 3, 3.5 and 4 stars", () => {
    beforeEach(async () => {
      await rateGames(db.prisma, viewerId, platform, [3, 3.5, 4]);
      await actionsOnWorld.backlogGame("Celeste", { ...platform });
    });

    it("gives no platform-based reason", async () => {
      const suggestions = await visit(viewerId, TODAY);

      expect(kindsOf(suggestions)).not.toContain("TASTE");
    });
  });

  describe("given a backlog game that is both Horror and Platform, horror rated 4.5 on average and platform rated 4", () => {
    beforeEach(async () => {
      await rateGames(db.prisma, viewerId, horror, [4, 4.5, 5]);
      await rateGames(db.prisma, viewerId, platform, [3.5, 4, 4.5]);
      await actionsOnWorld.backlogGame("Fear Jump", {
        ...horror,
        ...platform,
      });
    });

    it("names Horror, the higher rated of the two", async () => {
      const suggestions = await visit(viewerId, TODAY);

      expect(suggestions[0]?.game.title).toBe("Fear Jump");
      expect(suggestions[0]?.reason).toEqual({
        kind: "TASTE",
        categoryName: "Horror",
      });
    });
  });

  describe("given three horror games rated 4, 4.5 and 5 stars with different statuses, one not owned", () => {
    beforeEach(async () => {
      await createLibraryGame(db.prisma, viewerId, {
        title: "Rated While Playing",
        ...horror,
        status: "PLAYING",
        stars: 4,
      });
      await createLibraryGame(db.prisma, viewerId, {
        title: "Rated And Wanted",
        ...horror,
        stars: 4.5,
      });
      await createLibraryGame(db.prisma, viewerId, {
        title: "Rated Not Owned",
        ...horror,
        stars: 5,
        isOwned: false,
      });
      await actionsOnWorld.backlogGame("Signalis", { ...horror });
    });

    it("counts every rating, whatever the status or ownership", async () => {
      const suggestions = await visit(viewerId, TODAY);

      expect(suggestions[0]?.reason).toEqual({
        kind: "TASTE",
        categoryName: "Horror",
      });
    });
  });

  describe("given three horror games rated 4, 4.5 and 5 stars and one of them is removed from the library", () => {
    beforeEach(async () => {
      const rated = await rateGames(db.prisma, viewerId, horror, [4, 4.5, 5]);
      await actionsOnWorld.backlogGame("Signalis", { ...horror });
      await actions.removeFromLibrary(viewerId, rated[2]!.item.id);
    });

    it("no longer counts its rating, leaving two", async () => {
      const suggestions = await visit(viewerId, TODAY);

      expect(kindsOf(suggestions)).not.toContain("TASTE");
    });
  });
});

describe("followed person: {name} is playing this / {name} played this", () => {
  describe("given a followed person with a public profile started a backlog game 10 days ago", () => {
    beforeEach(async () => {
      const { game } = await actionsOnWorld.backlogGame("Hades");
      const alex = await actionsOnWorld.alexFollowedAndPublic();
      await followeeMovesGame(
        db.prisma,
        alex,
        game.id,
        addDays(TODAY, -10),
        "PLAYING"
      );
    });

    it("suggests the game, naming them as playing it", async () => {
      const suggestions = await visit(viewerId, TODAY);

      expect(suggestions).toHaveLength(1);
      expect(suggestions[0]).toMatchObject({
        kind: "FOLLOWED",
        game: { title: "Hades" },
        reason: { personName: "Alex", personStatus: "PLAYING" },
      });
    });
  });

  describe("given a followed person finished a backlog game 20 days ago, letting it go, rating it, and not owning it", () => {
    beforeEach(async () => {
      const { game } = await actionsOnWorld.backlogGame("Hades");
      const alex = await actionsOnWorld.alexFollowedAndPublic();
      const theirCopy = await followeeMovesGame(
        db.prisma,
        alex,
        game.id,
        addDays(TODAY, -20),
        "DONE",
        "LET_GO"
      );
      await actions.markNotOwned(alex.id, theirCopy.id);
    });

    it("says they played it", async () => {
      const suggestions = await visit(viewerId, TODAY);

      expect(suggestions[0]).toMatchObject({
        kind: "FOLLOWED",
        reason: { personName: "Alex", personStatus: "DONE" },
      });
    });

    it("tells nothing of their rating, finished or let go, or ownership", async () => {
      const suggestions = await visit(viewerId, TODAY);

      const everythingSent = JSON.stringify(suggestions);
      expect(everythingSent).not.toMatch(/rating|doneOutcome|LET_GO|FINISHED/i);
      expect(everythingSent).not.toMatch(/owned/i);
    });
  });

  describe("given the only followed-person activity on a backlog game was 120 days ago", () => {
    beforeEach(async () => {
      const { game } = await actionsOnWorld.backlogGame("Hades");
      const alex = await actionsOnWorld.alexFollowedAndPublic();
      await followeeMovesGame(
        db.prisma,
        alex,
        game.id,
        addDays(TODAY, -120),
        "PLAYING"
      );
    });

    it("suggests nothing for a followed person", async () => {
      const suggestions = await visit(viewerId, TODAY);

      expect(kindsOf(suggestions)).not.toContain("FOLLOWED");
    });
  });

  describe("given a followed person who later made their profile private is playing a backlog game", () => {
    beforeEach(async () => {
      const { game } = await actionsOnWorld.backlogGame("Hades");
      const alex = await actionsOnWorld.alexFollowedAndPublic();
      await followeeMovesGame(
        db.prisma,
        alex,
        game.id,
        addDays(TODAY, -3),
        "PLAYING"
      );
      await actions.makeProfilePrivate(alex.id);
    });

    it("mentions no one", async () => {
      const suggestions = await visit(viewerId, TODAY);

      expect(suggestions).toEqual([]);
    });
  });

  describe("given two followed people on the same game, the second playing it more recently", () => {
    beforeEach(async () => {
      const { game } = await actionsOnWorld.backlogGame("Hades");
      const alex = await actionsOnWorld.alexFollowedAndPublic();
      const robin = await createPublicPerson(db.prisma, "Robin");
      await actions.follow(viewerId, robin.id);
      await followeeMovesGame(
        db.prisma,
        alex,
        game.id,
        addDays(TODAY, -30),
        "PLAYING"
      );
      await followeeMovesGame(
        db.prisma,
        robin,
        game.id,
        addDays(TODAY, -2),
        "DONE"
      );
    });

    it("names the one whose change was most recent", async () => {
      const suggestions = await visit(viewerId, TODAY);

      expect(suggestions[0]?.reason).toEqual({
        kind: "FOLLOWED",
        personName: "Robin",
        personStatus: "DONE",
      });
    });
  });

  describe("given a followed person with no display name is playing a backlog game", () => {
    it("names them by their username", async () => {
      const { game } = await actionsOnWorld.backlogGame("Hades");
      const quiet = await createPublicPerson(db.prisma, "");
      await actions.follow(viewerId, quiet.id);
      await followeeMovesGame(
        db.prisma,
        quiet,
        game.id,
        addDays(TODAY, -3),
        "PLAYING"
      );

      const suggestions = await visit(viewerId, TODAY);

      expect(suggestions[0]?.reason).toMatchObject({
        personName: quiet.username,
      });
    });
  });
});

describe("short game: A short one: {length}", () => {
  describe("given an evening of 105 minutes, a taste suggestion, and a backlog game that takes 3 hours to the credits", () => {
    beforeEach(async () => {
      await actions.setEveningMinutes(viewerId, 105);
      await rateGames(db.prisma, viewerId, horror, [4, 4.5, 5]);
      await actionsOnWorld.backlogGame("Signalis", { ...horror });
      await actionsOnWorld.backlogGame("Short Walk", { hoursToCredits: 3 });
    });

    it("suggests that game as the short one, about 2 evenings long", async () => {
      const suggestions = await visit(viewerId, TODAY);

      expect(shortTitle(suggestions)).toBe("Short Walk");
      const short = suggestions.find(({ kind }) => kind === "SHORT");
      expect(short?.game.timeToCreditsSeconds).toBe(3 * 3600);
      expect(short?.reason).toEqual({ kind: "SHORT" });
    });
  });

  describe("given a game with no known length and a game of four evenings", () => {
    beforeEach(async () => {
      await rateGames(db.prisma, viewerId, horror, [4, 4.5, 5]);
      await actionsOnWorld.backlogGame("Signalis", { ...horror });
      await actionsOnWorld.backlogGame("Unmeasured");
      await actionsOnWorld.backlogGame("Long Walk", { hoursToCredits: 7 });
    });

    it("suggests neither as a short game", async () => {
      const suggestions = await visit(viewerId, TODAY);

      expect(kindsOf(suggestions)).not.toContain("SHORT");
    });
  });
});

describe("one game, one suggestion; each kind at most once", () => {
  describe("given qualifying games for all three kinds and no game qualifies for more than one", () => {
    beforeEach(async () => {
      await rateGames(db.prisma, viewerId, horror, [4, 4.5, 5]);
      await actionsOnWorld.backlogGame("Signalis", { ...horror });
      const { game } = await actionsOnWorld.backlogGame("Hades");
      const alex = await actionsOnWorld.alexFollowedAndPublic();
      await followeeMovesGame(
        db.prisma,
        alex,
        game.id,
        addDays(TODAY, -4),
        "PLAYING"
      );
      await actionsOnWorld.backlogGame("Short Walk", { hoursToCredits: 3 });
    });

    it("shows three suggestions, taste then followed person then short game, each for a different reason", async () => {
      const suggestions = await visit(viewerId, TODAY);

      expect(titlesOf(suggestions)).toEqual([
        "Signalis",
        "Hades",
        "Short Walk",
      ]);
      expect(kindsOf(suggestions)).toEqual(["TASTE", "FOLLOWED", "SHORT"]);
      expect(elements.reasonKinds(suggestions).size).toBe(3);
    });
  });

  describe("given at least two qualifying games for each kind", () => {
    beforeEach(async () => {
      await rateGames(db.prisma, viewerId, horror, [4, 4.5, 5]);
      await actionsOnWorld.backlogGame("Signalis", { ...horror });
      await actionsOnWorld.backlogGame("Amnesia", { ...horror });
      const alex = await actionsOnWorld.alexFollowedAndPublic();
      for (const title of ["Hades", "Tunic"]) {
        const { game } = await actionsOnWorld.backlogGame(title);
        await followeeMovesGame(
          db.prisma,
          alex,
          game.id,
          addDays(TODAY, -4),
          "PLAYING"
        );
      }
      await actionsOnWorld.backlogGame("Short Walk", { hoursToCredits: 3 });
      await actionsOnWorld.backlogGame("Short Run", { hoursToCredits: 2 });
    });

    it("shows exactly three suggestions", async () => {
      const suggestions = await visit(viewerId, TODAY);

      expect(suggestions).toHaveLength(3);
    });
  });

  describe("given the only short game in the backlog is also the taste suggestion", () => {
    beforeEach(async () => {
      await rateGames(db.prisma, viewerId, horror, [4, 4.5, 5]);
      await actionsOnWorld.backlogGame("Short Scare", {
        ...horror,
        hoursToCredits: 3,
      });
    });

    it("shows it once, as the taste suggestion, with no short-game suggestion", async () => {
      const suggestions = await visit(viewerId, TODAY);

      expect(titlesOf(suggestions)).toEqual(["Short Scare"]);
      expect(kindsOf(suggestions)).toEqual(["TASTE"]);
    });
  });

  describe("given no followed person qualifies, and taste and short-game suggestions exist", () => {
    beforeEach(async () => {
      await rateGames(db.prisma, viewerId, horror, [4, 4.5, 5]);
      await actionsOnWorld.backlogGame("Signalis", { ...horror });
      await actionsOnWorld.backlogGame("Short Walk", { hoursToCredits: 3 });
    });

    it("shows two suggestions and neither mentions a followed person", async () => {
      const suggestions = await visit(viewerId, TODAY);

      expect(kindsOf(suggestions)).toEqual(["TASTE", "SHORT"]);
    });
  });
});
