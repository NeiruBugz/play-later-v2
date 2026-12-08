/**
 * Integration tests for markYearReviewOpenedWorker and the "opened" rule
 * (spec 033, tech section 2.8).
 *
 * Contract: only the recap page's client mount effect marks a recap opened.
 * It writes the owner's own row, sets firstOpenedAt once and never moves it.
 * A loader call (what a hover-preload runs) writes no row and no
 * firstOpenedAt, however often it runs.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getYearReviewPageDataWorker } from "@/features/view-year-review/api/get-year-review-page-data.worker";
import { markYearReviewOpenedWorker } from "@/features/view-year-review/api/mark-year-review-opened.worker";
import { NotFoundError, UnauthorizedError } from "@/shared/lib/errors";

import { createUser, createYearReview } from "../../factories/db.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";

const OPEN_DECEMBER_2026 = new Date("2026-12-10T12:00:00.000Z");
const LATER_DECEMBER_2026 = new Date("2026-12-20T12:00:00.000Z");
const JANUARY_2_2027 = new Date("2027-01-02T12:00:00.000Z");
const ACCOUNT_CREATED_AT = new Date("2026-03-01T12:00:00.000Z");
const NEW_YORK = "America/New_York";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("mark_year_review_opened");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

function createOwner() {
  return createUser(db.prisma, { createdAt: ACCOUNT_CREATED_AT });
}

function markOpened({
  userId,
  year = 2026,
  now = OPEN_DECEMBER_2026,
  timeZone = NEW_YORK,
}: {
  userId: string | undefined;
  year?: number;
  now?: Date;
  timeZone?: string | null;
}) {
  return markYearReviewOpenedWorker(userId, { year }, { timeZone, now });
}

function findRow(userId: string, year = 2026) {
  return db.prisma.yearReview.findUnique({
    where: { userId_year: { userId, year } },
  });
}

describe("markYearReviewOpenedWorker", () => {
  it("creates the owner's row with firstOpenedAt when none exists", async () => {
    const owner = await createOwner();

    await markOpened({ userId: owner.id });

    expect(await findRow(owner.id)).toMatchObject({
      status: "OPEN",
      timeZone: NEW_YORK,
      firstOpenedAt: OPEN_DECEMBER_2026,
    });
  });

  it("sets firstOpenedAt on an existing unopened row", async () => {
    const owner = await createOwner();
    await createYearReview(db.prisma, { userId: owner.id, year: 2026 });

    await markOpened({ userId: owner.id });

    expect((await findRow(owner.id))?.firstOpenedAt).toEqual(
      OPEN_DECEMBER_2026
    );
  });

  it("keeps the first opened instant on a later open", async () => {
    const owner = await createOwner();
    await markOpened({ userId: owner.id });

    await markOpened({ userId: owner.id, now: LATER_DECEMBER_2026 });

    expect((await findRow(owner.id))?.firstOpenedAt).toEqual(
      OPEN_DECEMBER_2026
    );
  });

  it("writes nothing for a closed year", async () => {
    const owner = await createOwner();

    await markOpened({ userId: owner.id, now: JANUARY_2_2027 });

    expect(await findRow(owner.id)).toBeNull();
  });

  it("throws NotFoundError for a year the recap does not cover", async () => {
    const owner = await createOwner();

    await expect(markOpened({ userId: owner.id, year: 2025 })).rejects.toThrow(
      NotFoundError
    );
  });

  it("throws UnauthorizedError without a session", async () => {
    await expect(markOpened({ userId: undefined })).rejects.toThrow(
      UnauthorizedError
    );
  });
});

describe("a preload-style loader call", () => {
  async function runLoader(userId: string, handle: string) {
    await getYearReviewPageDataWorker(
      userId,
      { handle, year: "2026" },
      { timeZone: NEW_YORK, now: OPEN_DECEMBER_2026 }
    );
  }

  it("creates no row", async () => {
    const owner = await createOwner();

    await runLoader(owner.id, owner.username as string);

    expect(await findRow(owner.id)).toBeNull();
  });

  it("leaves firstOpenedAt unset on an existing row", async () => {
    const owner = await createOwner();
    await createYearReview(db.prisma, { userId: owner.id, year: 2026 });

    await runLoader(owner.id, owner.username as string);
    await runLoader(owner.id, owner.username as string);

    expect((await findRow(owner.id))?.firstOpenedAt).toBeNull();
  });
});
