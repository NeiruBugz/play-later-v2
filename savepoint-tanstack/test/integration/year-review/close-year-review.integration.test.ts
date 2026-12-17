/**
 * Integration tests for closeYearReview and readClosedYearReview (spec 033,
 * tech section 2.6).
 *
 * Contract: a recap closes once, at or after the local end of its year. The
 * snapshot is written by a compare-and-set, so concurrent closes agree on one
 * winner, and nothing that changes afterwards (statuses, notes, library
 * removals) reaches the stored content.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { closeYearReview } from "@/entities/year-review/api/close-year-review.server";
import { readClosedYearReview } from "@/entities/year-review/api/read-closed-year-review.server";
import {
  ConflictError,
  NotFoundError,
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

const YEAR = 2026;
const JANUARY_10_2027 = new Date("2027-01-10T12:00:00.000Z");
const LAST_SECOND_OF_2026_UTC = new Date("2026-12-31T23:59:59.000Z");
const KIRITIMATI_YEAR_END = new Date("2026-12-31T10:00:00.000Z");

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("close_year_review");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

function closeAt(
  userId: string,
  overrides: Partial<Parameters<typeof closeYearReview>[0]> = {}
) {
  return closeYearReview({
    userId,
    year: YEAR,
    source: "READ",
    now: JANUARY_10_2027,
    ...overrides,
  });
}

function storedRow(userId: string) {
  return db.prisma.yearReview.findUniqueOrThrow({
    where: { userId_year: { userId, year: YEAR } },
  });
}

async function seedYear(userOverrides: Parameters<typeof createUser>[1] = {}) {
  const user = await createUser(db.prisma, userOverrides);
  const finishedGame = await createGame(db.prisma, { title: "Finished One" });
  const playingGame = await createGame(db.prisma, { title: "Still Playing" });
  const removedGame = await createGame(db.prisma, { title: "Removed Later" });

  const finishedItem = await createLibraryItem(db.prisma, {
    userId: user.id,
    gameId: finishedGame.id,
    status: "DONE",
    doneOutcome: "FINISHED",
    statusChangedAt: new Date("2026-06-10T18:00:00.000Z"),
  });
  await createPlay(db.prisma, {
    libraryItemId: finishedItem.id,
    startedAt: new Date("2026-06-01T18:00:00.000Z"),
    finishedAt: new Date("2026-06-10T18:00:00.000Z"),
  });
  const note = await createNote(db.prisma, {
    userId: user.id,
    gameId: finishedGame.id,
    libraryItemId: finishedItem.id,
    content: "Loved the ending.",
    prompt: "STAYED",
    playedMinutes: 120,
    createdAt: new Date("2026-06-05T20:00:00.000Z"),
  });

  const playingItem = await createLibraryItem(db.prisma, {
    userId: user.id,
    gameId: playingGame.id,
    status: "PLAYING",
    withOpenPlay: false,
  });
  await createPlay(db.prisma, {
    libraryItemId: playingItem.id,
    startedAt: new Date("2026-09-01T18:00:00.000Z"),
  });

  const removedItem = await createLibraryItem(db.prisma, {
    userId: user.id,
    gameId: removedGame.id,
    status: "DONE",
    doneOutcome: "LET_GO",
    statusChangedAt: new Date("2026-03-12T18:00:00.000Z"),
  });

  return {
    user,
    note,
    finishedItem,
    removedItem,
    removedGame,
    finishedGame,
    playingGame,
  };
}

describe("closeYearReview: refuses before the local year end", () => {
  it("refuses one second before Jan 1 00:00 in UTC and writes nothing", async () => {
    const user = await createUser(db.prisma, { timeZone: "UTC" });

    await expect(
      closeAt(user.id, { now: LAST_SECOND_OF_2026_UTC })
    ).rejects.toBeInstanceOf(ConflictError);

    expect(
      await db.prisma.yearReview.count({
        where: { userId: user.id, year: YEAR, status: "CLOSED" },
      })
    ).toBe(0);
  });

  it("measures the year end in the user's zone: closed at Kiritimati midnight, refused one second earlier", async () => {
    const user = await createUser(db.prisma, {
      timeZone: "Pacific/Kiritimati",
    });

    await expect(
      closeAt(user.id, { now: new Date(KIRITIMATI_YEAR_END.getTime() - 1000) })
    ).rejects.toBeInstanceOf(ConflictError);

    const closed = await closeAt(user.id, { now: KIRITIMATI_YEAR_END });
    expect(closed.content.timeZone).toBe("Pacific/Kiritimati");
    expect(closed.closedAt).toEqual(KIRITIMATI_YEAR_END);
  });

  it("refuses an unknown user with NotFoundError", async () => {
    await expect(closeAt("no-such-user")).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("closeYearReview: which time zone is used", () => {
  it("prefers the request's zone over the user's stored zone", async () => {
    const user = await createUser(db.prisma, { timeZone: "Europe/Paris" });

    const { content } = await closeAt(user.id, {
      requestTimeZone: "Asia/Tokyo",
    });

    expect(content.timeZone).toBe("Asia/Tokyo");
    expect((await storedRow(user.id)).timeZone).toBe("Asia/Tokyo");
  });

  it("uses the stored zone when the request has none", async () => {
    const user = await createUser(db.prisma, { timeZone: "Europe/Paris" });

    const { content } = await closeAt(user.id);

    expect(content.timeZone).toBe("Europe/Paris");
  });

  it("uses the request's zone when the user has no stored zone", async () => {
    const user = await createUser(db.prisma, { timeZone: null });

    const { content } = await closeAt(user.id, {
      requestTimeZone: "Asia/Tokyo",
    });

    expect(content.timeZone).toBe("Asia/Tokyo");
  });

  it("uses UTC when neither is usable", async () => {
    const user = await createUser(db.prisma, { timeZone: "Not/AZone" });

    const { content } = await closeAt(user.id, {
      requestTimeZone: "Also/Not",
    });

    expect(content.timeZone).toBe("UTC");
  });
});

describe("closeYearReview: the stored snapshot", () => {
  it("creates the closed row when none exists and returns what it stored", async () => {
    const { user, finishedGame } = await seedYear({ timeZone: "UTC" });

    const result = await closeAt(user.id, { source: "SCHEDULED" });

    const row = await storedRow(user.id);
    expect(row).toMatchObject({
      status: "CLOSED",
      closeSource: "SCHEDULED",
      timeZone: "UTC",
      closedAt: JANUARY_10_2027,
      gotyKey: null,
    });
    expect(row.content).toEqual(result.content);
    expect(result).toMatchObject({
      closedAt: JANUARY_10_2027,
      gotyKey: null,
    });
    expect(result.content).toMatchObject({
      v: 1,
      year: YEAR,
      isOpen: false,
      numbers: { done: 2, started: 2, notes: 1 },
    });
    expect(result.content.games[`lib:${finishedGame.id}`]?.title).toBe(
      "Finished One"
    );
  });

  it("closes an existing OPEN row and keeps its firstOpenedAt", async () => {
    const user = await createUser(db.prisma, { timeZone: "UTC" });
    const firstOpenedAt = new Date("2026-12-05T10:00:00.000Z");
    await createYearReview(db.prisma, {
      userId: user.id,
      status: "OPEN",
      firstOpenedAt,
    });

    await closeAt(user.id);

    expect(await storedRow(user.id)).toMatchObject({
      status: "CLOSED",
      firstOpenedAt,
    });
  });

  it("is idempotent: a second close returns the same snapshot and rewrites nothing", async () => {
    const { user } = await seedYear({ timeZone: "UTC" });
    const first = await closeAt(user.id, { source: "SCHEDULED" });
    const before = await storedRow(user.id);

    const second = await closeAt(user.id, {
      source: "READ",
      now: new Date("2027-01-20T12:00:00.000Z"),
      requestTimeZone: "Asia/Tokyo",
    });

    expect(second).toEqual(first);
    expect(await storedRow(user.id)).toEqual(before);
  });

  it("leaves out facts dated after the local year end", async () => {
    const user = await createUser(db.prisma, { timeZone: "UTC" });
    const game = await createGame(db.prisma);
    await createNote(db.prisma, {
      userId: user.id,
      gameId: game.id,
      content: "Written in January.",
      playedMinutes: 60,
      createdAt: new Date("2027-01-02T10:00:00.000Z"),
    });

    const { content } = await closeAt(user.id);

    expect(content.numbers.notes).toBeUndefined();
    expect(content.games).toEqual({});
  });
});

describe("closeYearReview: concurrent closes", () => {
  it("gives one winner: every caller returns the stored content and closedAt", async () => {
    const { user } = await seedYear({ timeZone: null });
    const zones = [
      "Europe/Paris",
      "Asia/Tokyo",
      "America/Chicago",
      "Pacific/Auckland",
      "UTC",
      "Europe/London",
    ];

    const results = await Promise.all(
      zones.map((requestTimeZone, index) =>
        closeAt(user.id, {
          requestTimeZone,
          now: new Date(JANUARY_10_2027.getTime() + index * 1000),
          source: index % 2 === 0 ? "READ" : "SCHEDULED",
        })
      )
    );

    const row = await storedRow(user.id);
    expect(zones).toContain(row.timeZone);
    for (const result of results) {
      expect(result.content).toEqual(row.content);
      expect(result.closedAt).toEqual(row.closedAt);
      expect(result.content.timeZone).toBe(row.timeZone);
    }
    const winners = results.filter(
      ({ closedAt }) => closedAt.getTime() === row.closedAt?.getTime()
    );
    expect(winners).toHaveLength(results.length);
  });
});

describe("closeYearReview: the snapshot never changes after the close (spec 2.10)", () => {
  it("ignores a game moved back to Playing, an edited note and a removed library item", async () => {
    const { user, note, finishedItem, removedItem, removedGame } =
      await seedYear({ timeZone: "UTC" });
    const closed = await closeAt(user.id);
    expect(JSON.stringify(closed.content)).toContain("Loved the ending.");
    expect(JSON.stringify(closed.content)).toContain("Removed Later");
    const storedBefore = (await storedRow(user.id)).content;

    await db.prisma.libraryItem.update({
      where: { id: finishedItem.id },
      data: {
        status: "PLAYING",
        doneOutcome: null,
        statusChangedAt: new Date("2027-02-01T10:00:00.000Z"),
      },
    });
    await db.prisma.journalEntry.update({
      where: { id: note.id },
      data: { content: "I changed my mind about the ending." },
    });
    await db.prisma.libraryItem.delete({ where: { id: removedItem.id } });
    await db.prisma.game.delete({ where: { id: removedGame.id } });

    const read = await readClosedYearReview(user.id, YEAR);
    const reclosed = await closeAt(user.id, {
      now: new Date("2027-02-02T10:00:00.000Z"),
    });

    expect(read?.content).toEqual(closed.content);
    expect(reclosed.content).toEqual(closed.content);
    expect((await storedRow(user.id)).content).toEqual(storedBefore);
    expect(JSON.stringify(read?.content)).not.toContain("changed my mind");
  });
});

describe("closeYearReview: a dangling game of the year", () => {
  it("keeps a pick that is a game of the month-by-month section", async () => {
    const { user, finishedGame } = await seedYear({ timeZone: "UTC" });
    const gotyKey = `lib:${finishedGame.id}`;
    await createYearReview(db.prisma, { userId: user.id, gotyKey });

    const result = await closeAt(user.id);

    expect(result.gotyKey).toBe(gotyKey);
    expect((await storedRow(user.id)).gotyKey).toBe(gotyKey);
  });

  it("drops a pick that is in the frozen games but has no month-by-month row", async () => {
    const { user } = await seedYear({ timeZone: "UTC" });
    const upNextGame = await createGame(db.prisma, { title: "Only Up Next" });
    await createLibraryItem(db.prisma, {
      userId: user.id,
      gameId: upNextGame.id,
      status: "WANT",
      upNextPosition: 1,
    });
    const gotyKey = `lib:${upNextGame.id}`;
    await createYearReview(db.prisma, { userId: user.id, gotyKey });

    const result = await closeAt(user.id);

    expect(Object.keys(result.content.games)).toContain(gotyKey);
    expect(result.content.gotyCandidates).not.toContain(gotyKey);
    expect(result.gotyKey).toBeNull();
    expect((await storedRow(user.id)).gotyKey).toBeNull();
  });

  it("drops a pick whose game is not in the frozen content", async () => {
    const { user } = await seedYear({ timeZone: "UTC" });
    await createYearReview(db.prisma, {
      userId: user.id,
      gotyKey: "lib:a-game-that-is-gone",
    });

    const result = await closeAt(user.id);

    expect(result.gotyKey).toBeNull();
    expect((await storedRow(user.id)).gotyKey).toBeNull();
  });
});

describe("readClosedYearReview", () => {
  it("returns null for a missing or still-open recap", async () => {
    const missing = await createUser(db.prisma);
    const open = await createUser(db.prisma);
    await createYearReview(db.prisma, { userId: open.id, status: "OPEN" });

    expect(await readClosedYearReview(missing.id, YEAR)).toBeNull();
    expect(await readClosedYearReview(open.id, YEAR)).toBeNull();
  });

  it("returns the parsed content, pick and close time of a closed recap", async () => {
    const { user, finishedGame } = await seedYear({ timeZone: "UTC" });
    const gotyKey = `lib:${finishedGame.id}`;
    await createYearReview(db.prisma, { userId: user.id, gotyKey });
    const closed = await closeAt(user.id);

    expect(await readClosedYearReview(user.id, YEAR)).toEqual({
      content: closed.content,
      gotyKey,
      closedAt: closed.closedAt,
    });
  });

  it("throws a ValidationError for a content version it does not know", async () => {
    const user = await createUser(db.prisma);
    await createYearReview(db.prisma, {
      userId: user.id,
      status: "CLOSED",
      content: { v: 2, year: YEAR },
    });

    await expect(readClosedYearReview(user.id, YEAR)).rejects.toBeInstanceOf(
      ValidationError
    );
  });
});
