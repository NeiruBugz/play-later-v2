/**
 * Integration tests for listUsersToClose (spec 033, tech section 2.6).
 *
 * Contract: the year-end sweep pages every user who may still owe a closed
 * recap for the year: created before Jan 1 of the next year at 14:00 UTC, no
 * CLOSED row yet, and the year already over in the user's own time zone.
 * Paging is by user id, and the cursor follows the last user scanned, so a page
 * that refinement thins out still moves on.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { listUsersToClose } from "@/entities/year-review/api/list-users-to-close.server";

import { createUser, createYearReview } from "../../factories/db.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";

const YEAR = 2026;
const JANUARY_2_2027 = new Date("2027-01-02T14:00:00.000Z");
const JUST_AFTER_UTC_NEW_YEAR = new Date("2027-01-01T00:30:00.000Z");

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("list_users_to_close");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

beforeEach(async () => {
  await db.prisma.user.deleteMany();
});

function signUp(
  id: string,
  createdAt: string,
  overrides: Parameters<typeof createUser>[1] = {}
) {
  return createUser(db.prisma, {
    id,
    email: `${id}@example.com`,
    username: id,
    usernameNormalized: id,
    createdAt: new Date(createdAt),
    ...overrides,
  });
}

function sweep(
  overrides: Partial<Parameters<typeof listUsersToClose>[0]> = {}
) {
  return listUsersToClose({ year: YEAR, now: JANUARY_2_2027, ...overrides });
}

describe("listUsersToClose: who is listed", () => {
  it("lists a user who never opened a recap", async () => {
    await signUp("never-opened", "2026-03-01T10:00:00.000Z");

    const { userIds } = await sweep();

    expect(userIds).toEqual(["never-opened"]);
  });

  it("lists a Dec 15 signup", async () => {
    await signUp("december-signup", "2026-12-15T09:00:00.000Z");

    const { userIds } = await sweep();

    expect(userIds).toEqual(["december-signup"]);
  });

  it("lists a user whose recap row is still OPEN", async () => {
    const user = await signUp("open-row", "2026-02-01T10:00:00.000Z");
    await createYearReview(db.prisma, {
      userId: user.id,
      year: YEAR,
      status: "OPEN",
    });

    const { userIds } = await sweep();

    expect(userIds).toEqual(["open-row"]);
  });

  it("lists a user whose only CLOSED row is for another year", async () => {
    const user = await signUp("closed-other-year", "2025-02-01T10:00:00.000Z");
    await createYearReview(db.prisma, {
      userId: user.id,
      year: YEAR - 1,
      status: "CLOSED",
    });

    const { userIds } = await sweep();

    expect(userIds).toEqual(["closed-other-year"]);
  });

  it("skips a user whose recap for the year is already CLOSED", async () => {
    const user = await signUp("already-closed", "2026-02-01T10:00:00.000Z");
    await createYearReview(db.prisma, {
      userId: user.id,
      year: YEAR,
      status: "CLOSED",
    });
    await signUp("still-owed", "2026-02-02T10:00:00.000Z");

    const { userIds } = await sweep();

    expect(userIds).toEqual(["still-owed"]);
  });

  it("skips a user created after the year ended, even by an hour", async () => {
    await signUp("joined-new-year", "2027-01-01T01:00:00.000Z");
    await signUp("joined-next-month", "2027-02-01T10:00:00.000Z");

    const { userIds } = await sweep();

    expect(userIds).toEqual([]);
  });

  it("skips a user created in the year but only after it ended in their own time zone", async () => {
    await signUp("auckland-new-year", "2026-12-31T12:00:00.000Z", {
      timeZone: "Pacific/Auckland",
    });
    await signUp("utc-new-year", "2026-12-31T12:00:00.000Z");

    const { userIds } = await sweep();

    expect(userIds).toEqual(["utc-new-year"]);
  });
});

describe("listUsersToClose: the user's own time zone", () => {
  it("skips a user whose local year has not ended yet", async () => {
    await signUp("west-of-utc", "2026-03-01T10:00:00.000Z", {
      timeZone: "Etc/GMT+12",
    });
    await signUp("east-of-utc", "2026-03-01T10:00:00.000Z", {
      timeZone: "Pacific/Kiritimati",
    });

    const { userIds } = await sweep({ now: JUST_AFTER_UTC_NEW_YEAR });

    expect(userIds).toEqual(["east-of-utc"]);
  });

  it("treats a missing or invalid stored time zone as UTC", async () => {
    await signUp("no-zone", "2026-03-01T10:00:00.000Z", { timeZone: null });
    await signUp("bad-zone", "2026-03-01T10:00:00.000Z", {
      timeZone: "Not/AZone",
    });

    const { userIds } = await sweep({ now: JUST_AFTER_UTC_NEW_YEAR });

    expect(userIds).toEqual(["bad-zone", "no-zone"]);
  });

  it("lists nobody while the year is still running", async () => {
    await signUp("early", "2026-03-01T10:00:00.000Z");

    const { userIds } = await sweep({
      now: new Date("2026-12-20T12:00:00.000Z"),
    });

    expect(userIds).toEqual([]);
  });
});

describe("listUsersToClose: paging", () => {
  async function signUpMany(ids: string[]) {
    for (const id of ids) {
      await signUp(id, "2026-03-01T10:00:00.000Z");
    }
  }

  it("returns a null cursor when everything fits on one page", async () => {
    await signUpMany(["u1", "u2"]);

    const result = await sweep({ limit: 5 });

    expect(result).toEqual({ userIds: ["u1", "u2"], nextCursor: null });
  });

  it("walks every user exactly once, in id order, across pages", async () => {
    await signUpMany(["u1", "u2", "u3", "u4", "u5"]);

    const first = await sweep({ limit: 2 });
    expect(first).toEqual({ userIds: ["u1", "u2"], nextCursor: "u2" });

    const second = await sweep({ limit: 2, cursor: first.nextCursor });
    expect(second).toEqual({ userIds: ["u3", "u4"], nextCursor: "u4" });

    const third = await sweep({ limit: 2, cursor: second.nextCursor });
    expect(third).toEqual({ userIds: ["u5"], nextCursor: null });
  });

  it("ends with a null cursor after a page that exactly fills the limit and is the last", async () => {
    await signUpMany(["u1", "u2"]);

    const first = await sweep({ limit: 2 });
    const second = await sweep({ limit: 2, cursor: first.nextCursor });

    expect(second).toEqual({ userIds: [], nextCursor: null });
  });

  it("keeps paging past skipped users, following the last scanned id", async () => {
    await signUp("u1", "2026-03-01T10:00:00.000Z");
    await signUp("u2", "2026-03-01T10:00:00.000Z", {
      timeZone: "Etc/GMT+12",
    });
    await signUp("u3", "2026-03-01T10:00:00.000Z");
    const closed = await signUp("u4", "2026-03-01T10:00:00.000Z");
    await createYearReview(db.prisma, {
      userId: closed.id,
      year: YEAR,
      status: "CLOSED",
    });
    await signUp("u5", "2026-03-01T10:00:00.000Z");

    const first = await sweep({ limit: 2, now: JUST_AFTER_UTC_NEW_YEAR });
    expect(first).toEqual({ userIds: ["u1"], nextCursor: "u2" });

    const second = await sweep({
      limit: 2,
      cursor: first.nextCursor,
      now: JUST_AFTER_UTC_NEW_YEAR,
    });
    expect(second).toEqual({ userIds: ["u3", "u5"], nextCursor: "u5" });

    const third = await sweep({
      limit: 2,
      cursor: second.nextCursor,
      now: JUST_AFTER_UTC_NEW_YEAR,
    });
    expect(third).toEqual({ userIds: [], nextCursor: null });
  });

  it("defaults to a page of 200 users", async () => {
    await db.prisma.user.createMany({
      data: Array.from({ length: 201 }, (_, index) => {
        const id = `bulk-${String(index).padStart(3, "0")}`;
        return {
          id,
          email: `${id}@example.com`,
          createdAt: new Date("2026-03-01T10:00:00.000Z"),
        };
      }),
    });

    const first = await sweep();
    expect(first.userIds).toHaveLength(200);
    expect(first.nextCursor).toBe("bulk-199");

    const second = await sweep({ cursor: first.nextCursor });
    expect(second).toEqual({ userIds: ["bulk-200"], nextCursor: null });
  });
});
