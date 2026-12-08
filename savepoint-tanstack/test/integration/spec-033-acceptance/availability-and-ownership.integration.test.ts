/**
 * @spec: 033-year-in-review
 * @regression
 *
 * Functional spec 2.1, 2.2 and 2.3: when a person's year in review exists, where
 * they find it, and that nobody else can. One person is walked through the
 * calendar (Nov 30, Dec 1, Dec 31, Jan 2, the next November and December) with
 * the real Home, Profile and page workers; a second person tries every door.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { getDashboardPageDataWorker } from "@/features/dashboard/api/get-dashboard-page-data.worker";
import { getPublicProfilePageDataWorker } from "@/features/profile-overview/api/get-public-profile-page-data.worker";
import { getYearReviewPageDataWorker } from "@/features/view-year-review/api/get-year-review-page-data.worker";
import { markYearReviewOpenedWorker } from "@/features/view-year-review/api/mark-year-review-opened.worker";
import { NotFoundError, UnauthorizedError } from "@/shared/lib/errors";

import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";
import {
  at,
  createOwner,
  DECEMBER_1_2026,
  JANUARY_2_2027,
  NOVEMBER_30_2026,
  NOVEMBER_30_2027,
  openRecap,
  seedSession,
  UTC,
} from "./support.ts";

const DECEMBER_31_2026_LAST_SECOND = at("2026-12-31T23:59:59.000");
const DECEMBER_5_2027 = at("2027-12-05T12:00:00.000");

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("spec-033-availability-ownership");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

type Owner = Awaited<ReturnType<typeof createOwner>>;

function homeEntry(owner: Owner, now: Date) {
  return getDashboardPageDataWorker(owner.id, { timeZone: UTC, now }).then(
    ({ yearReview }) => yearReview
  );
}

function profileEntry(viewerId: string | undefined, owner: Owner, now: Date) {
  return getPublicProfilePageDataWorker(
    viewerId,
    { username: owner.username as string },
    { timeZone: UTC, now }
  ).then(({ yearReview }) => yearReview);
}

function pageFor(
  viewerId: string | undefined,
  handle: string,
  year: string,
  now: Date
) {
  return getYearReviewPageDataWorker(
    viewerId,
    { handle, year },
    { timeZone: UTC, now }
  );
}

function openYear(owner: Owner, year: number, now: Date) {
  return markYearReviewOpenedWorker(owner.id, { year }, { timeZone: UTC, now });
}

describe("given a person whose account is older than 2026", () => {
  let owner: Owner;

  beforeEach(async () => {
    owner = await createOwner(db);
    await seedSession(db, {
      userId: owner.id,
      title: "Calendar Game",
      minutes: 60,
      writtenAt: "2026-06-01T20:00:00.000",
    });
  });

  describe("on November 30, 2026, before the recap exists (2.1, 2.2)", () => {
    it("shows no card on Home", async () => {
      expect(await homeEntry(owner, NOVEMBER_30_2026)).toBeNull();
    });

    it("shows no Year in review link on their Profile", async () => {
      expect(await profileEntry(owner.id, owner, NOVEMBER_30_2026)).toBeNull();
    });

    it("answers Page not found at the 2026 address", async () => {
      await expect(
        pageFor(owner.id, owner.username as string, "2026", NOVEMBER_30_2026)
      ).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe("on December 1, 2026 before opening the recap (2.2)", () => {
    it("shows the card on Home", async () => {
      expect(await homeEntry(owner, DECEMBER_1_2026)).toMatchObject({
        year: 2026,
        opened: false,
      });
    });

    it("shows no Year in review link on their Profile", async () => {
      expect(await profileEntry(owner.id, owner, DECEMBER_1_2026)).toBeNull();
    });

    it("opens the recap, open, from the card", async () => {
      const page = await openRecap({ owner, now: DECEMBER_1_2026 });

      expect(page.state).toBe("OPEN");
    });
  });

  describe("on December 1, 2026 after opening the recap once (2.2)", () => {
    beforeEach(async () => {
      await openYear(owner, 2026, DECEMBER_1_2026);
    });

    it("replaces the card with the one-line link on Home", async () => {
      expect(await homeEntry(owner, DECEMBER_1_2026)).toMatchObject({
        year: 2026,
        opened: true,
      });
    });

    it("lists the recap on their Profile", async () => {
      expect(await profileEntry(owner.id, owner, DECEMBER_1_2026)).toEqual({
        years: [2026],
        handle: owner.username,
      });
    });

    it("still shows the Home link on the last second of December 31", async () => {
      expect(
        await homeEntry(owner, DECEMBER_31_2026_LAST_SECOND)
      ).toMatchObject({ year: 2026, opened: true });
    });
  });

  describe("on January 2, 2027 without ever having opened the 2026 recap (2.2)", () => {
    it("shows no card or link on Home", async () => {
      expect(await homeEntry(owner, JANUARY_2_2027)).toBeNull();
    });

    it("lists the 2026 recap on their Profile", async () => {
      expect(await profileEntry(owner.id, owner, JANUARY_2_2027)).toEqual({
        years: [2026],
        handle: owner.username,
      });
    });

    it("opens the 2026 recap from that link, closed", async () => {
      const page = await openRecap({ owner, now: JANUARY_2_2027 });

      expect(page.state).toBe("CLOSED");
    });
  });

  describe("on November 30, 2027 (2.1)", () => {
    it("opens the 2026 recap with a switcher that lists no 2027", async () => {
      const page = await openRecap({ owner, now: NOVEMBER_30_2027 });

      expect(page.listedYears).toEqual([2026]);
    });

    it("answers Page not found for 2027, the current year before December", async () => {
      await expect(
        pageFor(owner.id, owner.username as string, "2027", NOVEMBER_30_2027)
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it("answers Page not found for 2025, a year before the first recap", async () => {
      await expect(
        pageFor(owner.id, owner.username as string, "2025", NOVEMBER_30_2027)
      ).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe("in December 2027 after opening the 2027 recap (2.2)", () => {
    beforeEach(async () => {
      await openYear(owner, 2027, DECEMBER_5_2027);
    });

    it("lists 2027 first on their Profile, so its link opens the 2027 recap", async () => {
      expect(await profileEntry(owner.id, owner, DECEMBER_5_2027)).toEqual({
        years: [2027, 2026],
        handle: owner.username,
      });
    });

    it("offers 2026 in the 2027 recap's switcher", async () => {
      const page = await openRecap({
        owner,
        year: "2027",
        now: DECEMBER_5_2027,
      });

      expect(page.listedYears).toEqual([2027, 2026]);
    });
  });
});

describe("given someone who signs up on December 15, 2026 (2.0 recap year)", () => {
  it("still gets the 2026 recap, empty, in the year they joined", async () => {
    const newcomer = await createOwner(db, {
      createdAt: at("2026-12-15T09:00:00.000"),
    });

    const page = await openRecap({
      owner: newcomer,
      now: at("2026-12-20T12:00:00.000"),
    });

    expect(page.state).toBe("OPEN");
    expect(page.content.numbers).toEqual({});
  });

  it("has no 2026 recap if they signed up after the year ended", async () => {
    const lateJoiner = await createOwner(db, {
      createdAt: at("2027-01-05T09:00:00.000"),
    });

    await expect(
      pageFor(
        lateJoiner.id,
        lateJoiner.username as string,
        "2026",
        at("2027-02-01T12:00:00.000")
      )
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("given Person B has a public Profile and has opened their recap (2.3)", () => {
  let personA: Owner;
  let personB: Owner;

  beforeEach(async () => {
    personA = await createOwner(db);
    personB = await createOwner(db, { isPublicProfile: true });
    await seedSession(db, {
      userId: personA.id,
      title: "Person A Secret Game",
      minutes: 90,
      writtenAt: "2026-06-01T20:00:00.000",
    });
    await seedSession(db, {
      userId: personB.id,
      title: "Person B Game",
      minutes: 120,
      writtenAt: "2026-07-01T20:00:00.000",
    });
    await openYear(personB, 2026, DECEMBER_1_2026);
  });

  it("shows Person A no year in review link or card for Person B", async () => {
    const seenByA = await getPublicProfilePageDataWorker(
      personA.id,
      { username: personB.username as string },
      { timeZone: UTC, now: DECEMBER_1_2026 }
    );

    expect(seenByA.yearReview).toBeNull();
    expect(JSON.stringify(seenByA)).not.toContain("year-in-review");
    expect(await profileEntry(personB.id, personB, DECEMBER_1_2026)).toEqual({
      years: [2026],
      handle: personB.username,
    });
  });

  it("shows a signed-out visitor no link either", async () => {
    expect(await profileEntry(undefined, personB, DECEMBER_1_2026)).toBeNull();
  });

  it("gives Person B Page not found at Person A's address, by username or generated handle", async () => {
    for (const handle of [
      personA.username as string,
      personA.generatedHandle,
    ]) {
      await expect(
        pageFor(personB.id, handle, "2026", DECEMBER_1_2026)
      ).rejects.toBeInstanceOf(NotFoundError);
    }
  });

  it("asks a signed-out visitor to sign in at Person A's address", async () => {
    await expect(
      pageFor(undefined, personA.username as string, "2026", DECEMBER_1_2026)
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("opens Person A's recap for Person A, with only Person A's games", async () => {
    const page = await openRecap({ owner: personA, now: DECEMBER_1_2026 });

    const titles = Object.values(page.content.games).map(({ title }) => title);
    expect(titles).toEqual(["Person A Secret Game"]);
  });

  it("opens Person B's recap for Person B, with none of Person A's games", async () => {
    const page = await openRecap({ owner: personB, now: DECEMBER_1_2026 });

    expect(JSON.stringify(page.content)).not.toContain("Person A Secret Game");
    expect(JSON.stringify(page.content)).toContain("Person B Game");
  });
});
