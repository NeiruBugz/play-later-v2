/**
 * Integration tests for getYearReviewPageDataWorker (spec 033, tech sections
 * 2.7 and 2.8).
 *
 * Contract: one of four answers. No time-zone cookie asks the browser to write
 * one; the viewer's generated handle while they own a username redirects to the
 * username; the viewer's own address returns the live-computed recap for the
 * open year and the frozen snapshot for a past year (closed on first read, then
 * served unchanged); anything else (another person's address, a year the recap
 * does not cover, a malformed year) is one NotFoundError. Opening the open
 * year's recap writes nothing but the viewer's own time zone.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getYearReviewPageDataWorker } from "@/features/view-year-review/api/get-year-review-page-data.worker";
import {
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "@/shared/lib/errors";

import {
  createGame,
  createLibraryItem,
  createNote,
  createPlay,
  createUser,
  createYearReview,
} from "../../factories/db.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";

const OPEN_DECEMBER_2026 = new Date("2026-12-10T12:00:00.000Z");
const JANUARY_10_2027 = new Date("2027-01-10T12:00:00.000Z");
const CLOSED_FEBRUARY_2027 = new Date("2027-02-01T12:00:00.000Z");
const ACCOUNT_CREATED_AT = new Date("2026-03-01T12:00:00.000Z");
const NEW_YORK = "America/New_York";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("view_year_review_page_data");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

function createOwner(overrides: Parameters<typeof createUser>[1] = {}) {
  return createUser(db.prisma, { createdAt: ACCOUNT_CREATED_AT, ...overrides });
}

function openPage({
  userId,
  handle,
  year = "2026",
  timeZone = NEW_YORK,
  now = OPEN_DECEMBER_2026,
}: {
  userId: string;
  handle: string;
  year?: string;
  timeZone?: string | null;
  now?: Date;
}) {
  return getYearReviewPageDataWorker(
    userId,
    { handle, year },
    { timeZone, now }
  );
}

describe("getYearReviewPageDataWorker: no time-zone cookie", () => {
  it("asks the browser for its time zone instead of guessing UTC", async () => {
    const owner = await createOwner();

    const result = await openPage({
      userId: owner.id,
      handle: owner.username as string,
      timeZone: null,
    });

    expect(result).toEqual({ kind: "needs-time-zone" });
  });

  it("stores no time zone for the viewer", async () => {
    const owner = await createOwner();

    await openPage({
      userId: owner.id,
      handle: owner.username as string,
      timeZone: null,
    });

    const stored = await db.prisma.user.findUniqueOrThrow({
      where: { id: owner.id },
    });
    expect(stored.timeZone).toBeNull();
  });
});

describe("getYearReviewPageDataWorker: canonical address", () => {
  it("redirects the generated handle to the username once the viewer has one", async () => {
    const owner = await createOwner();

    const result = await openPage({
      userId: owner.id,
      handle: owner.generatedHandle,
    });

    expect(result).toEqual({ kind: "canonical", handle: owner.username });
  });
});

describe("getYearReviewPageDataWorker: an open recap", () => {
  it("returns the live-computed numbers from the viewer's own rows", async () => {
    const owner = await createOwner({ eveningMinutes: 120 });
    const stayedGame = await createGame(db.prisma);
    const juneGame = await createGame(db.prisma);
    const item = await createLibraryItem(db.prisma, {
      userId: owner.id,
      gameId: stayedGame.id,
    });
    await createPlay(db.prisma, {
      libraryItemId: item.id,
      startedAt: new Date("2026-05-01T12:00:00.000Z"),
    });
    await createNote(db.prisma, {
      userId: owner.id,
      gameId: stayedGame.id,
      playedMinutes: 60,
      createdAt: new Date("2026-12-02T12:00:00.000Z"),
    });
    await createNote(db.prisma, {
      userId: owner.id,
      gameId: juneGame.id,
      playedMinutes: 30,
      createdAt: new Date("2026-06-10T12:00:00.000Z"),
    });

    const result = await openPage({
      userId: owner.id,
      handle: owner.username as string,
    });

    expect(result).toMatchObject({
      kind: "ready",
      state: "OPEN",
      timeZone: NEW_YORK,
      handle: owner.username,
      gotyKey: null,
      listedYears: [2026],
    });
    if (result.kind !== "ready") throw new Error("expected a ready result");
    expect(result.content).toMatchObject({
      v: 1,
      year: 2026,
      timeZone: NEW_YORK,
      eveningMinutes: 120,
      isOpen: true,
      numbers: {
        gamesPlayed: 2,
        minutesPlayed: 90,
        started: 1,
        notes: 2,
        busiestMonth: 12,
      },
    });
  });

  it("opens by the generated handle while the viewer has no username", async () => {
    const owner = await createOwner({
      username: null,
      usernameNormalized: null,
    });

    const result = await openPage({
      userId: owner.id,
      handle: owner.generatedHandle,
    });

    expect(result).toMatchObject({
      kind: "ready",
      handle: owner.generatedHandle,
    });
  });

  it("returns the picked game of the year from the viewer's row", async () => {
    const owner = await createOwner();
    await createYearReview(db.prisma, {
      userId: owner.id,
      year: 2026,
      gotyKey: "library:abc",
    });

    const result = await openPage({
      userId: owner.id,
      handle: owner.username as string,
    });

    expect(result).toMatchObject({ kind: "ready", gotyKey: "library:abc" });
  });

  it("does not create a recap row just by being opened", async () => {
    const owner = await createOwner();

    await openPage({ userId: owner.id, handle: owner.username as string });

    expect(
      await db.prisma.yearReview.count({ where: { userId: owner.id } })
    ).toBe(0);
  });

  it("does not count another person's rows", async () => {
    const owner = await createOwner();
    const other = await createOwner();
    const game = await createGame(db.prisma);
    await createNote(db.prisma, {
      userId: other.id,
      gameId: game.id,
      playedMinutes: 45,
      createdAt: new Date("2026-12-03T12:00:00.000Z"),
    });

    const result = await openPage({
      userId: owner.id,
      handle: owner.username as string,
    });

    if (result.kind !== "ready") throw new Error("expected a ready result");
    expect(result.content.numbers).toEqual({});
  });
});

describe("getYearReviewPageDataWorker: a past year", () => {
  async function seedPlayedGame(userId: string) {
    const game = await createGame(db.prisma);
    const item = await createLibraryItem(db.prisma, {
      userId,
      gameId: game.id,
      status: "DONE",
      doneOutcome: "FINISHED",
      statusChangedAt: new Date("2026-06-10T18:00:00.000Z"),
    });
    await createPlay(db.prisma, {
      libraryItemId: item.id,
      startedAt: new Date("2026-06-01T18:00:00.000Z"),
      finishedAt: new Date("2026-06-10T18:00:00.000Z"),
    });
    await createNote(db.prisma, {
      userId,
      gameId: game.id,
      libraryItemId: item.id,
      playedMinutes: 90,
      createdAt: new Date("2026-06-05T20:00:00.000Z"),
    });
    return { game, item };
  }

  function openClosedPage(owner: { id: string; username: string | null }) {
    return openPage({
      userId: owner.id,
      handle: owner.username as string,
      now: JANUARY_10_2027,
    });
  }

  function readyOrThrow(result: Awaited<ReturnType<typeof openPage>>) {
    if (result.kind !== "ready") throw new Error("expected a ready result");
    return result;
  }

  it("answers CLOSED with a content that is no longer open", async () => {
    const owner = await createOwner();

    const result = await openPage({
      userId: owner.id,
      handle: owner.username as string,
      now: CLOSED_FEBRUARY_2027,
    });

    expect(result).toMatchObject({ kind: "ready", state: "CLOSED" });
    expect(readyOrThrow(result).content.isOpen).toBe(false);
  });

  it("closes the year on the first read, with source READ", async () => {
    const owner = await createOwner();
    await seedPlayedGame(owner.id);

    const result = readyOrThrow(await openClosedPage(owner));

    const row = await db.prisma.yearReview.findUniqueOrThrow({
      where: { userId_year: { userId: owner.id, year: 2026 } },
    });
    expect(row).toMatchObject({
      status: "CLOSED",
      closeSource: "READ",
      closedAt: JANUARY_10_2027,
    });
    expect(row.content).toEqual(result.content);
    expect(result.content).toMatchObject({
      isOpen: false,
      numbers: { gamesPlayed: 1, notes: 1 },
    });
  });

  it("serves the same content on a second read after the library changes", async () => {
    const owner = await createOwner();
    const { game, item } = await seedPlayedGame(owner.id);
    const first = readyOrThrow(await openClosedPage(owner));

    await db.prisma.libraryItem.update({
      where: { id: item.id },
      data: { status: "PLAYING", doneOutcome: null },
    });
    await createNote(db.prisma, {
      userId: owner.id,
      gameId: game.id,
      playedMinutes: 600,
      createdAt: new Date("2026-07-01T20:00:00.000Z"),
    });
    const second = readyOrThrow(await openClosedPage(owner));

    expect(second.content).toEqual(first.content);
    expect(JSON.stringify(second.content)).toBe(
      JSON.stringify(readyOrThrow(await openClosedPage(owner)).content)
    );
    expect(second.state).toBe("CLOSED");
  });

  it("serves a closed recap even after the library item is removed", async () => {
    const owner = await createOwner();
    const { item } = await seedPlayedGame(owner.id);
    const first = readyOrThrow(await openClosedPage(owner));

    await db.prisma.libraryItem.delete({ where: { id: item.id } });
    const second = readyOrThrow(await openClosedPage(owner));

    expect(second.content).toEqual(first.content);
  });

  it("returns the game of the year picked after the close", async () => {
    const owner = await createOwner();
    await seedPlayedGame(owner.id);
    const first = readyOrThrow(await openClosedPage(owner));
    expect(first.gotyKey).toBeNull();
    const [pickedKey] = Object.keys(first.content.games);

    await db.prisma.yearReview.update({
      where: { userId_year: { userId: owner.id, year: 2026 } },
      data: { gotyKey: pickedKey },
    });
    const second = readyOrThrow(await openClosedPage(owner));

    expect(second.gotyKey).toBe(pickedKey);
    expect(second.content).toEqual(first.content);
  });

  it("keeps a game of the year picked before the close", async () => {
    const owner = await createOwner();
    const { game } = await seedPlayedGame(owner.id);
    await createYearReview(db.prisma, {
      userId: owner.id,
      year: 2026,
      gotyKey: `lib:${game.id}`,
    });

    const result = readyOrThrow(await openClosedPage(owner));

    expect(result.gotyKey).toBe(`lib:${game.id}`);
  });

  it("closes in the cookie's time zone when the viewer had none stored", async () => {
    const owner = await createOwner({ timeZone: null });

    const result = readyOrThrow(
      await openPage({
        userId: owner.id,
        handle: owner.username as string,
        timeZone: "Asia/Tokyo",
        now: JANUARY_10_2027,
      })
    );

    expect(result.timeZone).toBe("Asia/Tokyo");
    expect(result.content.timeZone).toBe("Asia/Tokyo");
  });

  it("throws a ValidationError when the stored content has an unknown version", async () => {
    const owner = await createOwner();
    await createYearReview(db.prisma, {
      userId: owner.id,
      year: 2026,
      status: "CLOSED",
      content: { v: 99, year: 2026 },
    });

    await expect(openClosedPage(owner)).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("getYearReviewPageDataWorker: the viewer's time zone", () => {
  it("stores the cookie's time zone on the viewer", async () => {
    const owner = await createOwner();

    await openPage({ userId: owner.id, handle: owner.username as string });

    const stored = await db.prisma.user.findUniqueOrThrow({
      where: { id: owner.id },
    });
    expect(stored.timeZone).toBe(NEW_YORK);
  });

  it("replaces a stale stored time zone", async () => {
    const owner = await createOwner({ timeZone: "Europe/Berlin" });

    await openPage({ userId: owner.id, handle: owner.username as string });

    const stored = await db.prisma.user.findUniqueOrThrow({
      where: { id: owner.id },
    });
    expect(stored.timeZone).toBe(NEW_YORK);
  });

  it("leaves the viewer row untouched when the time zone is unchanged", async () => {
    const owner = await createOwner({ timeZone: NEW_YORK });
    const before = await db.prisma.user.findUniqueOrThrow({
      where: { id: owner.id },
    });

    await openPage({ userId: owner.id, handle: owner.username as string });

    const after = await db.prisma.user.findUniqueOrThrow({
      where: { id: owner.id },
    });
    expect(after.updatedAt).toEqual(before.updatedAt);
  });
});

describe("getYearReviewPageDataWorker: not found", () => {
  it("rejects another person's username", async () => {
    const owner = await createOwner();
    const other = await createOwner();

    await expect(
      openPage({ userId: owner.id, handle: other.username as string })
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rejects a year the recap does not cover", async () => {
    const owner = await createOwner();

    await expect(
      openPage({
        userId: owner.id,
        handle: owner.username as string,
        year: "2025",
      })
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it.each(["26", "20266", "twenty", "2026.5", "-2026", ""])(
    "rejects the malformed year %j",
    async (year) => {
      const owner = await createOwner();

      await expect(
        openPage({ userId: owner.id, handle: owner.username as string, year })
      ).rejects.toBeInstanceOf(NotFoundError);
    }
  );
});

describe("getYearReviewPageDataWorker: signed out", () => {
  it("throws UnauthorizedError without a user id", async () => {
    await expect(
      getYearReviewPageDataWorker(
        undefined,
        { handle: "anyone", year: "2026" },
        { timeZone: NEW_YORK, now: OPEN_DECEMBER_2026 }
      )
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });
});
