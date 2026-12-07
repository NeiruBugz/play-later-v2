/**
 * Integration tests for getYearReview, the owner gate (spec 033, tech
 * section 2.8).
 *
 * Contract: the viewer is loaded by id and the handle is matched against the
 * viewer's own username or generated handle only. Another person's username or
 * generated handle, a made-up handle and an unavailable year are all the same
 * NotFoundError, so nobody can learn which addresses exist.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getYearReview } from "@/entities/year-review/api/get-year-review.server";
import { NotFoundError } from "@/shared/lib/errors";

import { createUser, createYearReview } from "../../factories/db.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";

const OPEN_DECEMBER_2026 = new Date("2026-12-10T12:00:00.000Z");
const CLOSED_FEBRUARY_2027 = new Date("2027-02-01T12:00:00.000Z");
const NOVEMBER_2026 = new Date("2026-11-30T12:00:00.000Z");
const ACCOUNT_CREATED_AT = new Date("2026-03-01T12:00:00.000Z");

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("get_year_review");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

function createOwner(overrides: Parameters<typeof createUser>[1] = {}) {
  return createUser(db.prisma, { createdAt: ACCOUNT_CREATED_AT, ...overrides });
}

function openRecap(
  input: { viewerId: string; handle: string } & {
    year?: number;
    now?: Date;
  }
) {
  return getYearReview({
    year: 2026,
    timeZone: "UTC",
    now: OPEN_DECEMBER_2026,
    ...input,
  });
}

describe("getYearReview: the handle must be the viewer's own", () => {
  it("rejects another person's username", async () => {
    const viewer = await createOwner();
    const other = await createOwner();

    await expect(
      openRecap({ viewerId: viewer.id, handle: other.username as string })
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rejects another person's generated handle", async () => {
    const viewer = await createOwner();
    const other = await createOwner({
      username: null,
      usernameNormalized: null,
    });

    await expect(
      openRecap({ viewerId: viewer.id, handle: other.generatedHandle })
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rejects a made-up handle", async () => {
    const viewer = await createOwner();

    await expect(
      openRecap({ viewerId: viewer.id, handle: "nobody-has-this-handle" })
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rejects a viewer id that matches no one", async () => {
    await expect(
      openRecap({ viewerId: "no-such-user", handle: "anyone" })
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("accepts the viewer's own username in any letter case", async () => {
    const viewer = await createOwner({
      username: "MixedCaseOwner",
      usernameNormalized: "mixedcaseowner",
    });

    for (const handle of [
      "MixedCaseOwner",
      "mixedcaseowner",
      "MIXEDCASEOWNER",
    ]) {
      const result = await openRecap({ viewerId: viewer.id, handle });
      expect(result).toMatchObject({ kind: "ready", state: "OPEN" });
    }
  });

  it("accepts the generated handle when the viewer has no username", async () => {
    const viewer = await createOwner({
      username: null,
      usernameNormalized: null,
    });

    const result = await openRecap({
      viewerId: viewer.id,
      handle: viewer.generatedHandle,
    });

    expect(result).toMatchObject({ kind: "ready", state: "OPEN" });
  });

  it("answers canonical with the username when the generated handle is used by a viewer who now has a username", async () => {
    const viewer = await createOwner();

    const result = await openRecap({
      viewerId: viewer.id,
      handle: viewer.generatedHandle,
    });

    expect(result).toEqual({ kind: "canonical", handle: viewer.username });
  });
});

describe("getYearReview: availability", () => {
  it("rejects a year before 2026, a future year and the current year before December", async () => {
    const viewer = await createOwner();
    const handle = viewer.username as string;

    await expect(
      openRecap({ viewerId: viewer.id, handle, year: 2025 })
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      openRecap({ viewerId: viewer.id, handle, year: 2027 })
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      openRecap({ viewerId: viewer.id, handle, now: NOVEMBER_2026 })
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rejects a year that ended before the account existed", async () => {
    const viewer = await createOwner({
      createdAt: new Date("2027-01-02T12:00:00.000Z"),
    });

    await expect(
      openRecap({
        viewerId: viewer.id,
        handle: viewer.username as string,
        now: CLOSED_FEBRUARY_2027,
      })
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("reports an unavailable year as NotFound even for the generated handle of a viewer with a username", async () => {
    const viewer = await createOwner();

    await expect(
      openRecap({
        viewerId: viewer.id,
        handle: viewer.generatedHandle,
        year: 2025,
      })
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("reports CLOSED for a past year", async () => {
    const viewer = await createOwner();

    const result = await openRecap({
      viewerId: viewer.id,
      handle: viewer.username as string,
      now: CLOSED_FEBRUARY_2027,
    });

    expect(result).toMatchObject({ kind: "ready", state: "CLOSED" });
  });
});

describe("getYearReview: viewer and row", () => {
  it("returns the viewer fields and no row before a recap row exists", async () => {
    const viewer = await createOwner({
      eveningMinutes: 120,
      timeZone: "Europe/Lisbon",
    });

    const result = await openRecap({
      viewerId: viewer.id,
      handle: viewer.username as string,
    });

    expect(result).toEqual({
      kind: "ready",
      state: "OPEN",
      viewer: {
        id: viewer.id,
        eveningMinutes: 120,
        createdAt: ACCOUNT_CREATED_AT,
        timeZone: "Europe/Lisbon",
        username: viewer.username,
        generatedHandle: viewer.generatedHandle,
      },
      row: null,
    });
  });

  it("returns the viewer's own row without its content, never another person's", async () => {
    const viewer = await createOwner();
    const other = await createOwner();
    const ownRow = await createYearReview(db.prisma, {
      userId: viewer.id,
      year: 2026,
      status: "OPEN",
      gotyKey: "game:abc",
      firstOpenedAt: new Date("2026-12-02T10:00:00.000Z"),
    });
    await createYearReview(db.prisma, {
      userId: other.id,
      year: 2026,
      status: "OPEN",
      gotyKey: "game:other",
    });

    const result = await openRecap({
      viewerId: viewer.id,
      handle: viewer.username as string,
    });

    if (result.kind !== "ready") {
      throw new Error("expected a ready result");
    }
    expect(result.row).toMatchObject({
      id: ownRow.id,
      status: "OPEN",
      gotyKey: "game:abc",
      firstOpenedAt: new Date("2026-12-02T10:00:00.000Z"),
    });
    expect(result.row).not.toHaveProperty("content");
  });

  it("does not select the closed content", async () => {
    const viewer = await createOwner();
    await createYearReview(db.prisma, {
      userId: viewer.id,
      year: 2026,
      status: "CLOSED",
    });

    const result = await openRecap({
      viewerId: viewer.id,
      handle: viewer.username as string,
      now: CLOSED_FEBRUARY_2027,
    });

    if (result.kind !== "ready") {
      throw new Error("expected a ready result");
    }
    expect(result.row).toMatchObject({ status: "CLOSED" });
    expect(result.row).not.toHaveProperty("content");
  });
});
