/**
 * @spec: 032-suggestions-from-owned-backlog
 * @regression
 *
 * Functional spec 2.1 (suggestions live only on the person's own Home) and 2.2
 * (which games can be suggested). Each exclusion is produced by the real
 * action a person takes (mark not owned, put in Up Next, finish a game) or by
 * the game's catalogue release date, and sits beside an eligible control game
 * so an empty answer cannot pass for the wrong reason.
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

import { getHomeSuggestionsWorker } from "@/features/home-suggestions/api/get-home-suggestions-fn.worker";
import { getPublicProfilePageDataWorker } from "@/features/profile-overview/api/get-public-profile-page-data.worker";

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
  rateGames,
  releasingInYear,
  releasingOn,
  titlesOf,
  TODAY,
  visit,
  wipeAllTables,
  type Release,
} from "./support.ts";

let db: IsolatedDatabase;
let viewerId: string;

beforeAll(async () => {
  db = await setupIsolatedDatabase("s032-which-games-and-where");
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
  backlogGame: (title: string, release?: Release) =>
    createLibraryGame(db.prisma, viewerId, {
      title,
      ...horror,
      ...(release ? { release } : {}),
    }),
};

describe("which games can be suggested", () => {
  describe("given a taste-qualifying game and an eligible control game", () => {
    let candidate: Awaited<ReturnType<typeof elements.backlogGame>>;

    beforeEach(async () => {
      candidate = await elements.backlogGame("Candidate");
      await elements.backlogGame("Control");
    });

    it("suggests the candidate first (the baseline every case below departs from)", async () => {
      expect(titlesOf(await visit(viewerId, TODAY))[0]).toBe("Candidate");
    });

    describe("when the person marks the candidate as not owned yet", () => {
      beforeEach(async () => {
        await actions.markNotOwned(viewerId, candidate.item.id);
      });

      it("suggests only the control", async () => {
        expect(titlesOf(await visit(viewerId, TODAY))).toEqual(["Control"]);
      });
    });

    describe("when the person puts the candidate in Up Next", () => {
      beforeEach(async () => {
        await actions.putInUpNext(viewerId, candidate.item.id);
      });

      it("suggests only the control", async () => {
        expect(titlesOf(await visit(viewerId, TODAY))).toEqual(["Control"]);
      });
    });

    describe("when the person has already finished the candidate", () => {
      beforeEach(async () => {
        await actions.markDone(viewerId, candidate.item.id, "FINISHED");
      });

      it("suggests only the control", async () => {
        expect(titlesOf(await visit(viewerId, TODAY))).toEqual(["Control"]);
      });
    });

    describe("when the person is already playing the candidate", () => {
      beforeEach(async () => {
        await actions.startPlaying(viewerId, candidate.item.id);
      });

      it("suggests only the control", async () => {
        expect(titlesOf(await visit(viewerId, TODAY))).toEqual(["Control"]);
      });
    });
  });

  describe.each([
    ["releases next month", releasingOn(addDays(TODAY, 30))],
    ["is dated only to the current year", releasingInYear(2026)],
    [
      "has no release date at all",
      { releaseDate: null, releaseDatePrecision: "TBA" } satisfies Release,
    ],
  ])("given an owned Want horror game that %s", (_label, release) => {
    beforeEach(async () => {
      await elements.backlogGame("Not Out Yet", release);
      await elements.backlogGame("Control");
    });

    it("suggests only the released control", async () => {
      expect(titlesOf(await visit(viewerId, TODAY))).toEqual(["Control"]);
    });
  });

  describe("given a game dated only to last year", () => {
    beforeEach(async () => {
      await elements.backlogGame("Released Last Year", releasingInYear(2025));
    });

    it("counts as released and can be suggested", async () => {
      expect(titlesOf(await visit(viewerId, TODAY))).toEqual([
        "Released Last Year",
      ]);
    });
  });
});

describe("suggestions are for the signed-in person's own Home", () => {
  describe("given a person with a suggestion and a public profile", () => {
    let otherId: string;
    let ownerUsername: string;

    beforeEach(async () => {
      await db.prisma.user.update({
        where: { id: viewerId },
        data: { isPublicProfile: true },
      });
      ownerUsername = (
        await db.prisma.user.findUniqueOrThrow({ where: { id: viewerId } })
      ).username as string;
      await elements.backlogGame("Signalis");
      otherId = (await createPerson(db.prisma, { isPublicProfile: true })).id;
      await actions.follow(otherId, viewerId);
    });

    it("has a suggestion on their own Home (the control for the cases below)", async () => {
      expect(titlesOf(await visit(viewerId, TODAY))).toEqual(["Signalis"]);
    });

    it("shows another signed-in person no suggestion anywhere on that profile", async () => {
      await visit(viewerId, TODAY);

      const profile = await getPublicProfilePageDataWorker(otherId, {
        username: ownerUsername,
      });

      expect(JSON.stringify(profile)).not.toMatch(
        /suggest|"reason"|rate Horror/i
      );
    });

    it("shows the owner none on their own profile either", async () => {
      await visit(viewerId, TODAY);

      const profile = await getPublicProfilePageDataWorker(viewerId, {
        username: ownerUsername,
      });

      expect(JSON.stringify(profile)).not.toMatch(
        /suggest|"reason"|rate Horror/i
      );
    });

    it("gives the other person their own Home, never this person's", async () => {
      await visit(viewerId, TODAY);

      const { suggestions } = await getHomeSuggestionsWorker(otherId, {
        today: TODAY,
      });

      expect(suggestions).toEqual([]);
    });
  });
});
