/**
 * @spec: 032-suggestions-from-owned-backlog
 * @regression
 *
 * Functional spec 2.5: the day's suggestions are chosen on the first visit and
 * hold all day; games take turns from day to day (an unopened day uses no
 * turn); and a suggestion leaves the moment its game stops being eligible or
 * its reason stops being true, the next game in that kind's turn taking its
 * place. The calendar is faked, so each day is a real device day sent to the
 * real worker.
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
  followedTitle,
  followeeMovesGame,
  horror,
  kindsOf,
  rateGames,
  shortTitle,
  tasteTitle,
  titlesOf,
  TODAY,
  tomorrow,
  visit,
  wipeAllTables,
  type LibraryGameSpec,
} from "./support.ts";

let db: IsolatedDatabase;
let viewerId: string;

const DAY_ONE = TODAY;
const DAY_TWO = addDays(TODAY, 1);
const DAY_THREE = addDays(TODAY, 2);

beforeAll(async () => {
  db = await setupIsolatedDatabase("s032-how-suggestions-change");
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

const actionsOnWorld = {
  backlogGame: (title: string, extra: Partial<LibraryGameSpec> = {}) =>
    createLibraryGame(db.prisma, viewerId, { title, ...extra }),
  followPublicPerson: async (name: string) => {
    const person = await createPublicPerson(db.prisma, name);
    await actions.follow(viewerId, person.id);
    return person;
  },
  followedPersonPlaysBacklogGame: async (
    person: { id: string },
    title: string,
    daysAgo = 4
  ) => {
    const { game } = await actionsOnWorld.backlogGame(title);
    const theirCopy = await followeeMovesGame(
      db.prisma,
      person,
      game.id,
      addDays(TODAY, -daysAgo),
      "PLAYING"
    );
    clock.at(TODAY);
    return theirCopy;
  },
};

describe("chosen once a day", () => {
  describe("given the person saw three suggestions this morning", () => {
    let morning: Awaited<ReturnType<typeof visit>>;

    beforeEach(async () => {
      await rateGames(db.prisma, viewerId, horror, [4, 4.5, 5]);
      await actionsOnWorld.backlogGame("Signalis", { ...horror });
      await actionsOnWorld.backlogGame("Amnesia", { ...horror });
      const alex = await actionsOnWorld.followPublicPerson("Alex");
      await actionsOnWorld.followedPersonPlaysBacklogGame(alex, "Hades");
      await actionsOnWorld.followedPersonPlaysBacklogGame(alex, "Tunic");
      await actionsOnWorld.backlogGame("Short Walk", { hoursToCredits: 3 });
      await actionsOnWorld.backlogGame("Short Run", { hoursToCredits: 2 });
      morning = await visit(viewerId, TODAY, 8);
    });

    it("saw three (so the same-day check below compares something)", () => {
      expect(morning).toHaveLength(3);
    });

    describe("when they open Home again this evening without changing anything", () => {
      it("shows the same three suggestions in the same order", async () => {
        const evening = await visit(viewerId, TODAY, 21);

        expect(evening).toEqual(morning);
      });
    });
  });

  describe("given the section was hidden at the first visit today", () => {
    let thirdHorrorGame: Awaited<ReturnType<typeof createLibraryGame>>;

    beforeEach(async () => {
      await rateGames(db.prisma, viewerId, horror, [5, 5]);
      thirdHorrorGame = await actionsOnWorld.backlogGame("Amnesia", {
        ...horror,
        status: "DONE",
      });
      await actionsOnWorld.backlogGame("Signalis", { ...horror });
      expect(await visit(viewerId, TODAY, 8)).toEqual([]);
    });

    describe("when they rate games during the day so that Horror becomes highly rated and reopen Home", () => {
      it("is still hidden until the next day", async () => {
        await actions.rate(viewerId, thirdHorrorGame.item.id, 4.5);

        expect(await visit(viewerId, TODAY, 21)).toEqual([]);
        expect(titlesOf(await visit(viewerId, tomorrow))).toEqual(["Signalis"]);
      });
    });
  });
});

describe("taking turns", () => {
  describe("given at least two games qualify for each kind", () => {
    beforeEach(async () => {
      await rateGames(db.prisma, viewerId, horror, [4, 4.5, 5]);
      await actionsOnWorld.backlogGame("Signalis", { ...horror });
      await actionsOnWorld.backlogGame("Amnesia", { ...horror });
      const alex = await actionsOnWorld.followPublicPerson("Alex");
      await actionsOnWorld.followedPersonPlaysBacklogGame(alex, "Hades");
      await actionsOnWorld.followedPersonPlaysBacklogGame(alex, "Tunic");
      await actionsOnWorld.backlogGame("Short Walk", { hoursToCredits: 3 });
      await actionsOnWorld.backlogGame("Short Run", { hoursToCredits: 2 });
    });

    describe("when the person opens Home on two consecutive days", () => {
      it("shows a different game for each kind on the second day", async () => {
        const first = await visit(viewerId, DAY_ONE);
        const second = await visit(viewerId, DAY_TWO);

        expect(kindsOf(second)).toEqual(["TASTE", "FOLLOWED", "SHORT"]);
        expect(tasteTitle(second)).not.toBe(tasteTitle(first));
        expect(followedTitle(second)).not.toBe(followedTitle(first));
        expect(shortTitle(second)).not.toBe(shortTitle(first));
      });

      it("takes the oldest-added never-shown game first, then the next", async () => {
        const first = await visit(viewerId, DAY_ONE);
        const second = await visit(viewerId, DAY_TWO);

        expect(titlesOf(first)).toEqual(["Signalis", "Hades", "Short Walk"]);
        expect(titlesOf(second)).toEqual(["Amnesia", "Tunic", "Short Run"]);
      });
    });

    describe("when the person opens Home on Monday and Wednesday but not Tuesday", () => {
      it("shows on Wednesday what would have been shown on Tuesday", async () => {
        const monday = await visit(viewerId, DAY_ONE);
        const wednesday = await visit(viewerId, DAY_THREE);

        expect(titlesOf(monday)).toEqual(["Signalis", "Hades", "Short Walk"]);
        expect(titlesOf(wednesday)).toEqual(["Amnesia", "Tunic", "Short Run"]);
      });
    });
  });

  describe("given exactly three short games, none qualifying for another kind, and a taste suggestion every day", () => {
    beforeEach(async () => {
      await rateGames(db.prisma, viewerId, horror, [4, 4.5, 5]);
      await actionsOnWorld.backlogGame("Signalis", { ...horror });
      await actionsOnWorld.backlogGame("Short Walk", { hoursToCredits: 3 });
      await actionsOnWorld.backlogGame("Short Run", { hoursToCredits: 2 });
      await actionsOnWorld.backlogGame("Short Hop", { hoursToCredits: 1 });
    });

    describe("when the person opens Home on three consecutive days", () => {
      it("shows each short game exactly once", async () => {
        const days = [DAY_ONE, DAY_TWO, DAY_THREE];
        const shortGames: Array<string | undefined> = [];
        for (const day of days) {
          const suggestions = await visit(viewerId, day);
          expect(tasteTitle(suggestions)).toBe("Signalis");
          shortGames.push(shortTitle(suggestions));
        }

        expect([...shortGames].sort()).toEqual([
          "Short Hop",
          "Short Run",
          "Short Walk",
        ]);
      });
    });
  });
});

describe("leaving immediately, and replacement", () => {
  describe("given a taste suggestion is shown and another game qualifies for taste", () => {
    let shown: Awaited<ReturnType<typeof createLibraryGame>>;

    beforeEach(async () => {
      await rateGames(db.prisma, viewerId, horror, [4, 4.5, 5]);
      shown = await actionsOnWorld.backlogGame("Signalis", { ...horror });
      await actionsOnWorld.backlogGame("Amnesia", { ...horror });
      expect(tasteTitle(await visit(viewerId, TODAY, 8))).toBe("Signalis");
    });

    describe.each([
      [
        "starts it from its game page",
        () => actions.startPlaying(viewerId, shown.item.id),
      ],
      [
        "puts it in Up Next",
        () => actions.putInUpNext(viewerId, shown.item.id),
      ],
      [
        "marks it Done",
        () => actions.markDone(viewerId, shown.item.id, "FINISHED"),
      ],
      [
        "marks it as not owned from the library",
        () => actions.markNotOwned(viewerId, shown.item.id),
      ],
      [
        "removes it from the library",
        () => actions.removeFromLibrary(viewerId, shown.item.id),
      ],
    ])("when the person %s and returns to Home", (_label, act) => {
      it("shows the other game as the taste suggestion", async () => {
        await act();

        expect(tasteTitle(await visit(viewerId, TODAY, 21))).toBe("Amnesia");
      });
    });

    describe("when the person starts it and the other game takes its place", () => {
      it("has used up the replacement's turn, so the next day moves on", async () => {
        await actionsOnWorld.backlogGame("Outlast", { ...horror });
        await actions.startPlaying(viewerId, shown.item.id);
        expect(tasteTitle(await visit(viewerId, TODAY, 21))).toBe("Amnesia");

        expect(tasteTitle(await visit(viewerId, tomorrow))).toBe("Outlast");
      });
    });
  });

  describe("given the only taste suggestion is shown, beside a short game", () => {
    let shown: Awaited<ReturnType<typeof createLibraryGame>>;

    beforeEach(async () => {
      await rateGames(db.prisma, viewerId, horror, [4, 4.5, 5]);
      shown = await actionsOnWorld.backlogGame("Signalis", { ...horror });
      await actionsOnWorld.backlogGame("Short Walk", { hoursToCredits: 3 });
      expect(kindsOf(await visit(viewerId, TODAY, 8))).toEqual([
        "TASTE",
        "SHORT",
      ]);
    });

    describe("when it is started and no taste or followed suggestion remains", () => {
      it("removes the whole section, short game included", async () => {
        await actions.startPlaying(viewerId, shown.item.id);

        expect(await visit(viewerId, TODAY, 21)).toEqual([]);
      });
    });
  });

  describe("given a followed person's suggestion beside another followed person's game", () => {
    let alex: { id: string };
    let alexsCopy: Awaited<
      ReturnType<typeof actionsOnWorld.followedPersonPlaysBacklogGame>
    >;

    beforeEach(async () => {
      alex = await actionsOnWorld.followPublicPerson("Alex");
      const robin = await actionsOnWorld.followPublicPerson("Robin");
      alexsCopy = await actionsOnWorld.followedPersonPlaysBacklogGame(
        alex,
        "Hades"
      );
      await actionsOnWorld.followedPersonPlaysBacklogGame(robin, "Tunic");
      expect(titlesOf(await visit(viewerId, TODAY, 8))).toEqual(["Hades"]);
    });

    describe.each([
      [
        "makes their profile private",
        () => actions.makeProfilePrivate(alex.id),
      ],
      ["is unfollowed", () => actions.unfollow(viewerId, alex.id)],
      [
        "moves the game back to Want",
        () => actions.moveBackToWant(alex.id, alexsCopy.id),
      ],
      [
        "removes the game from their library",
        () => actions.removeFromLibrary(alex.id, alexsCopy.id),
      ],
    ])(
      "when the followed person %s and the person reopens Home the same day",
      (_label, act) => {
        it("no longer shows a suggestion naming them, and the other game takes over", async () => {
          await act();
          clock.at(TODAY);

          const suggestions = await visit(viewerId, TODAY, 21);

          expect(titlesOf(suggestions)).toEqual(["Tunic"]);
          expect(suggestions[0]?.reason).toMatchObject({ personName: "Robin" });
        });
      }
    );
  });

  describe("given a taste suggestion and a followed suggestion are shown", () => {
    let ratedGames: Awaited<ReturnType<typeof rateGames>>;

    beforeEach(async () => {
      ratedGames = await rateGames(db.prisma, viewerId, horror, [4, 4.5, 5]);
      await actionsOnWorld.backlogGame("Signalis", { ...horror });
      const alex = await actionsOnWorld.followPublicPerson("Alex");
      await actionsOnWorld.followedPersonPlaysBacklogGame(alex, "Hades");
      expect(kindsOf(await visit(viewerId, TODAY, 8))).toEqual([
        "TASTE",
        "FOLLOWED",
      ]);
    });

    describe("when the person's ratings no longer rate Horror highly", () => {
      it("drops the taste suggestion and keeps the followed one", async () => {
        await actions.rate(viewerId, ratedGames[0]!.item.id, 1);

        expect(kindsOf(await visit(viewerId, TODAY, 21))).toEqual(["FOLLOWED"]);
      });
    });
  });

  describe("given a short suggestion is shown beside a taste suggestion", () => {
    beforeEach(async () => {
      await rateGames(db.prisma, viewerId, horror, [4, 4.5, 5]);
      await actionsOnWorld.backlogGame("Signalis", { ...horror });
      await actionsOnWorld.backlogGame("Short Walk", { hoursToCredits: 3 });
      expect(kindsOf(await visit(viewerId, TODAY, 8))).toEqual([
        "TASTE",
        "SHORT",
      ]);
    });

    describe("when a change to the evening setting makes the game longer than short", () => {
      it("drops the short suggestion", async () => {
        await actions.setEveningMinutes(viewerId, 30);

        expect(kindsOf(await visit(viewerId, TODAY, 21))).toEqual(["TASTE"]);
      });
    });
  });
});
