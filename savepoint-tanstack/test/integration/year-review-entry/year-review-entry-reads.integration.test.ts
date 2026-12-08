/**
 * Integration tests for the year-in-review entry data (spec 033, tech section
 * 2.8): the Home slice, the owner-only Profile slice and the page's listedYears.
 *
 * Contract: Home shows a slice only while the year is OPEN, with the opening
 * tint only until the recap is opened. The Profile lists closed eligible years
 * since 2026 (no row needed) plus the current year once opened, for the owner
 * alone. The Home, Profile and Activity reads never load a stored recap's
 * content.
 */

import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { loadYearFacts } from "@/entities/year-review/api/load-year-facts.server";
import { getDashboardPageDataWorker } from "@/features/dashboard/api/get-dashboard-page-data.worker";
import { getPublicProfilePageDataWorker } from "@/features/profile-overview/api/get-public-profile-page-data.worker";
import { getYearReviewPageDataWorker } from "@/features/view-year-review/api/get-year-review-page-data.worker";

import {
  createGame,
  createNote,
  createUser,
  createYearReview,
} from "../../factories/db.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";

vi.mock("@/entities/year-review/api/load-year-facts.server", async () => {
  const actual = await vi.importActual<
    typeof import("@/entities/year-review/api/load-year-facts.server")
  >("@/entities/year-review/api/load-year-facts.server");
  return { ...actual, loadYearFacts: vi.fn(actual.loadYearFacts) };
});

const NOVEMBER_2026 = new Date("2026-11-20T12:00:00.000Z");
const OPEN_DECEMBER_2026 = new Date("2026-12-10T12:00:00.000Z");
const JANUARY_2_2027 = new Date("2027-01-02T12:00:00.000Z");
const OPEN_DECEMBER_2027 = new Date("2027-12-10T12:00:00.000Z");
const ACCOUNT_CREATED_AT = new Date("2026-03-01T12:00:00.000Z");
const NEW_YORK = "America/New_York";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("year_review_entry_reads");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

afterEach(() => {
  vi.mocked(loadYearFacts).mockClear();
});

function createOwner(overrides: Parameters<typeof createUser>[1] = {}) {
  return createUser(db.prisma, {
    createdAt: ACCOUNT_CREATED_AT,
    isPublicProfile: true,
    ...overrides,
  });
}

function openHome(
  userId: string,
  now: Date,
  timeZone: string | null = NEW_YORK
) {
  return getDashboardPageDataWorker(userId, { timeZone, now });
}

function openProfile({
  viewerId,
  username,
  now,
  timeZone = NEW_YORK,
}: {
  viewerId: string | undefined;
  username: string;
  now: Date;
  timeZone?: string | null;
}) {
  return getPublicProfilePageDataWorker(
    viewerId,
    { username },
    { timeZone, now }
  );
}

async function addEveningNote(userId: string, minutes: number, tint?: boolean) {
  const game = await createGame(
    db.prisma,
    tint ? { coverHue: 210, coverChroma: 0.08 } : {}
  );
  await createNote(db.prisma, {
    userId,
    gameId: game.id,
    playedMinutes: minutes,
    createdAt: new Date("2026-12-02T12:00:00.000Z"),
  });
}

describe("Home slice (getDashboardPageDataWorker)", () => {
  it("is null before December", async () => {
    const owner = await createOwner();

    const data = await openHome(owner.id, NOVEMBER_2026);

    expect(data.yearReview).toBeNull();
  });

  it("is null once the year is over", async () => {
    const owner = await createOwner();

    const data = await openHome(owner.id, JANUARY_2_2027);

    expect(data.yearReview).toBeNull();
  });

  it("is null without a time-zone cookie or a stored zone", async () => {
    const owner = await createOwner();

    const data = await openHome(owner.id, OPEN_DECEMBER_2026, null);

    expect(data.yearReview).toBeNull();
  });

  it("is the unopened card with the Most-evenings tint in December", async () => {
    const owner = await createOwner();
    await addEveningNote(owner.id, 30);
    await addEveningNote(owner.id, 120, true);

    const data = await openHome(owner.id, OPEN_DECEMBER_2026);

    expect(data.yearReview).toEqual({
      year: 2026,
      handle: owner.username,
      opened: false,
      tint: { hue: 210, chroma: 0.08 },
    });
  });

  it("has no tint when nothing was played", async () => {
    const owner = await createOwner();

    const data = await openHome(owner.id, OPEN_DECEMBER_2026);

    expect(data.yearReview).toMatchObject({ opened: false, tint: null });
  });

  it("falls back to the stored time zone when the cookie is missing", async () => {
    const owner = await createOwner({ timeZone: NEW_YORK });

    const data = await openHome(owner.id, OPEN_DECEMBER_2026, null);

    expect(data.yearReview).toMatchObject({ year: 2026, opened: false });
  });

  describe("once the recap has been opened", () => {
    it("is the plain link with no tint and loads no facts", async () => {
      const owner = await createOwner();
      await addEveningNote(owner.id, 120, true);
      await createYearReview(db.prisma, {
        userId: owner.id,
        year: 2026,
        firstOpenedAt: new Date("2026-12-03T12:00:00.000Z"),
      });
      vi.mocked(loadYearFacts).mockClear();

      const data = await openHome(owner.id, OPEN_DECEMBER_2026);

      expect(data.yearReview).toEqual({
        year: 2026,
        handle: owner.username,
        opened: true,
        tint: null,
      });
      expect(loadYearFacts).not.toHaveBeenCalled();
    });
  });

  it("uses the generated handle when the person has no username", async () => {
    const owner = await createOwner({
      username: null,
      usernameNormalized: null,
    });

    const data = await openHome(owner.id, OPEN_DECEMBER_2026);

    expect(data.yearReview?.handle).toBe(owner.generatedHandle);
  });
});

describe("Profile slice (getPublicProfilePageDataWorker)", () => {
  it("lists the closed year for the owner on Jan 2, 2027 although it was never opened", async () => {
    const owner = await createOwner();

    const page = await openProfile({
      viewerId: owner.id,
      username: owner.username as string,
      now: JANUARY_2_2027,
    });

    expect(page.yearReview).toEqual({ years: [2026], handle: owner.username });
  });

  it("is null in December until the open year has been opened", async () => {
    const owner = await createOwner();

    const page = await openProfile({
      viewerId: owner.id,
      username: owner.username as string,
      now: OPEN_DECEMBER_2026,
    });

    expect(page.yearReview).toBeNull();
  });

  it("lists the current year, newest first, once it has been opened", async () => {
    const owner = await createOwner();
    await createYearReview(db.prisma, {
      userId: owner.id,
      year: 2027,
      firstOpenedAt: new Date("2027-12-02T12:00:00.000Z"),
    });

    const page = await openProfile({
      viewerId: owner.id,
      username: owner.username as string,
      now: OPEN_DECEMBER_2027,
    });

    expect(page.yearReview).toEqual({
      years: [2027, 2026],
      handle: owner.username,
    });
  });

  it("carries nothing for another signed-in viewer", async () => {
    const owner = await createOwner();
    const other = await createOwner();

    const page = await openProfile({
      viewerId: other.id,
      username: owner.username as string,
      now: JANUARY_2_2027,
    });

    expect(page.yearReview).toBeNull();
    expect(JSON.stringify(page)).not.toContain(owner.generatedHandle);
  });

  it("carries nothing for an anonymous viewer", async () => {
    const owner = await createOwner();

    const page = await openProfile({
      viewerId: undefined,
      username: owner.username as string,
      now: JANUARY_2_2027,
    });

    expect(page.yearReview).toBeNull();
    expect(JSON.stringify(page)).not.toContain(owner.generatedHandle);
  });
});

describe("page listedYears (getYearReviewPageDataWorker)", () => {
  async function listedYearsOf(
    owner: { id: string; username: string | null },
    year: string,
    now: Date
  ) {
    const result = await getYearReviewPageDataWorker(
      owner.id,
      { handle: owner.username as string, year },
      { timeZone: NEW_YORK, now }
    );
    if (result.kind !== "ready") throw new Error("expected a ready page");
    return result.listedYears;
  }

  it("lists 2026 on Jan 2, 2027 although it was never opened", async () => {
    const owner = await createOwner();

    expect(await listedYearsOf(owner, "2026", JANUARY_2_2027)).toEqual([2026]);
  });

  it("lists the open year being viewed with the closed years before it", async () => {
    const owner = await createOwner();

    expect(await listedYearsOf(owner, "2027", OPEN_DECEMBER_2027)).toEqual([
      2027, 2026,
    ]);
  });
});

describe("stored recap content", () => {
  it("is never selected by the Home, Profile or Activity reads", async () => {
    const owner = await createOwner();
    await createYearReview(db.prisma, {
      userId: owner.id,
      year: 2026,
      status: "CLOSED",
      content: { v: 1, year: 2026, secret: "stored recap" },
    });
    const reads = [
      vi.spyOn(db.prisma.yearReview, "findUnique"),
      vi.spyOn(db.prisma.yearReview, "findFirst"),
      vi.spyOn(db.prisma.yearReview, "findMany"),
    ];

    await openHome(owner.id, OPEN_DECEMBER_2027);
    await openProfile({
      viewerId: owner.id,
      username: owner.username as string,
      now: JANUARY_2_2027,
    });

    const selects = reads.flatMap((read) =>
      read.mock.calls.map(([args]) => args?.select)
    );
    reads.forEach((read) => read.mockRestore());
    expect(selects.length).toBeGreaterThan(0);
    for (const select of selects) {
      expect(select).toBeDefined();
      expect(select).not.toHaveProperty("content");
    }
  });
});
