/**
 * Integration tests for setGameOfTheYearWorker and clearGameOfTheYearWorker
 * (spec 033, functional spec 2.12, tech sections 2.1, 2.2 and 2.8).
 *
 * Contract: the owner picks one game of the year from the games in that year's
 * month-by-month section (library games and off-library Steam games). While
 * the year is open the candidates are computed live; once it is closed they
 * are the frozen content's. Only `gotyKey` is written. Another person's
 * address, an unavailable year and a game that is not a candidate are refused.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { clearGameOfTheYearWorker } from "@/features/set-game-of-the-year/api/clear-game-of-the-year.worker";
import { setGameOfTheYearWorker } from "@/features/set-game-of-the-year/api/set-game-of-the-year.worker";
import {
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "@/shared/lib/errors";

import {
  createGame,
  createImportedGame,
  createLibraryItem,
  createNote,
  createSteamPlaytimeDelta,
  createUser,
  createYearReview,
} from "../../factories/db.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";

const YEAR = 2026;
const OPEN_DECEMBER_2026 = new Date("2026-12-10T12:00:00.000Z");
const JANUARY_10_2027 = new Date("2027-01-10T12:00:00.000Z");
const ACCOUNT_CREATED_AT = new Date("2026-03-01T12:00:00.000Z");
const UTC = "UTC";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("set_game_of_the_year");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

async function seedOwner(overrides: Parameters<typeof createUser>[1] = {}) {
  const user = await createUser(db.prisma, {
    createdAt: ACCOUNT_CREATED_AT,
    timeZone: UTC,
    ...overrides,
  });
  const gameA = await createGame(db.prisma, { title: "Game A" });
  const gameB = await createGame(db.prisma, { title: "Game B" });
  await createNote(db.prisma, {
    userId: user.id,
    gameId: gameA.id,
    content: "First game of the year.",
    playedMinutes: 60,
    createdAt: new Date("2026-02-10T20:00:00.000Z"),
  });
  await createNote(db.prisma, {
    userId: user.id,
    gameId: gameB.id,
    content: "Second game of the year.",
    playedMinutes: 60,
    createdAt: new Date("2026-05-10T20:00:00.000Z"),
  });
  return {
    user,
    handle: user.username!,
    keyA: `lib:${gameA.id}`,
    keyB: `lib:${gameB.id}`,
  };
}

function pick(
  userId: string,
  handle: string,
  gameKey: string,
  { now = OPEN_DECEMBER_2026, year = YEAR } = {}
) {
  return setGameOfTheYearWorker(
    userId,
    { handle, year, gameKey },
    { timeZone: UTC, now }
  );
}

function clearPick(
  userId: string,
  handle: string,
  { now = OPEN_DECEMBER_2026, year = YEAR } = {}
) {
  return clearGameOfTheYearWorker(
    userId,
    { handle, year },
    { timeZone: UTC, now }
  );
}

function storedRow(userId: string) {
  return db.prisma.yearReview.findUnique({
    where: { userId_year: { userId, year: YEAR } },
  });
}

describe("setGameOfTheYearWorker: while the year is open", () => {
  it("saves the pick on a new row and writes nothing else", async () => {
    const { user, handle, keyA } = await seedOwner();

    const result = await pick(user.id, handle, keyA);

    expect(result).toEqual({ gotyKey: keyA });
    expect(await storedRow(user.id)).toMatchObject({
      status: "OPEN",
      gotyKey: keyA,
      firstOpenedAt: null,
      content: null,
      closedAt: null,
    });
  });

  it("keeps firstOpenedAt on an existing row", async () => {
    const { user, handle, keyA } = await seedOwner();
    const firstOpenedAt = new Date("2026-12-05T10:00:00.000Z");
    await createYearReview(db.prisma, {
      userId: user.id,
      status: "OPEN",
      firstOpenedAt,
    });

    await pick(user.id, handle, keyA);

    expect(await storedRow(user.id)).toMatchObject({
      status: "OPEN",
      gotyKey: keyA,
      firstOpenedAt,
    });
  });

  it("changes the pick, then clears it", async () => {
    const { user, handle, keyA, keyB } = await seedOwner();
    await pick(user.id, handle, keyA);

    expect(await pick(user.id, handle, keyB)).toEqual({ gotyKey: keyB });
    expect((await storedRow(user.id))?.gotyKey).toBe(keyB);

    expect(await clearPick(user.id, handle)).toEqual({ gotyKey: null });
    expect((await storedRow(user.id))?.gotyKey).toBeNull();
  });

  it("clears nothing, and creates no row, when there was no pick", async () => {
    const { user, handle } = await seedOwner();

    await clearPick(user.id, handle);

    expect(await storedRow(user.id)).toBeNull();
  });

  it("accepts an off-library Steam game that has a month row", async () => {
    const { user, handle } = await seedOwner({
      steamId64: "76561198000000001",
    });
    await createImportedGame(db.prisma, {
      userId: user.id,
      storefrontGameId: "3001",
      name: "Steam Only",
    });
    await createSteamPlaytimeDelta(db.prisma, {
      userId: user.id,
      storefrontGameId: "3001",
      minutes: 90,
      recordedAt: new Date("2026-07-04T12:00:00.000Z"),
    });

    const result = await pick(user.id, handle, "steam:3001");

    expect(result).toEqual({ gotyKey: "steam:3001" });
    expect((await storedRow(user.id))?.gotyKey).toBe("steam:3001");
  });

  it("works from the generated handle while the person owns a username", async () => {
    const { user, keyA } = await seedOwner();
    const { generatedHandle } = await db.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { generatedHandle: true },
    });

    await pick(user.id, generatedHandle, keyA);

    expect((await storedRow(user.id))?.gotyKey).toBe(keyA);
  });
});

describe("setGameOfTheYearWorker: a game that is not a candidate", () => {
  it("refuses a made-up key with ValidationError and keeps the current pick", async () => {
    const { user, handle, keyA } = await seedOwner();
    await pick(user.id, handle, keyA);

    await expect(
      pick(user.id, handle, "lib:not-a-game")
    ).rejects.toBeInstanceOf(ValidationError);

    expect((await storedRow(user.id))?.gotyKey).toBe(keyA);
  });

  it("refuses a game with no month-by-month row, and writes no row", async () => {
    const { user, handle } = await seedOwner();
    const upNextGame = await createGame(db.prisma, { title: "Only Up Next" });
    await createLibraryItem(db.prisma, {
      userId: user.id,
      gameId: upNextGame.id,
      status: "WANT",
      upNextPosition: 1,
    });

    await expect(
      pick(user.id, handle, `lib:${upNextGame.id}`)
    ).rejects.toBeInstanceOf(ValidationError);

    expect(await storedRow(user.id)).toBeNull();
  });

  it("refuses another person's game", async () => {
    const owner = await seedOwner();
    const other = await seedOwner();

    await expect(
      pick(other.user.id, other.handle, owner.keyA)
    ).rejects.toBeInstanceOf(ValidationError);

    expect(await storedRow(other.user.id)).toBeNull();
  });
});

describe("setGameOfTheYearWorker: who may set it", () => {
  it("refuses another person at the owner's address with NotFoundError and changes nothing", async () => {
    const owner = await seedOwner();
    const intruder = await seedOwner();
    await pick(owner.user.id, owner.handle, owner.keyA);

    await expect(
      pick(intruder.user.id, owner.handle, owner.keyB)
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      clearPick(intruder.user.id, owner.handle)
    ).rejects.toBeInstanceOf(NotFoundError);

    expect((await storedRow(owner.user.id))?.gotyKey).toBe(owner.keyA);
    expect(await storedRow(intruder.user.id)).toBeNull();
  });

  it("refuses a year the recap does not cover with NotFoundError", async () => {
    const { user, handle, keyA } = await seedOwner();

    await expect(
      pick(user.id, handle, keyA, { year: YEAR + 1 })
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      clearPick(user.id, handle, { year: YEAR - 1 })
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("refuses a signed-out caller", async () => {
    await expect(
      setGameOfTheYearWorker(
        undefined,
        { handle: "someone", year: YEAR, gameKey: "lib:x" },
        { timeZone: UTC }
      )
    ).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(
      clearGameOfTheYearWorker(
        undefined,
        { handle: "someone", year: YEAR },
        { timeZone: UTC }
      )
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });
});

describe("setGameOfTheYearWorker: after the year closed", () => {
  it("closes an unclosed past year first, then saves the pick on the frozen row", async () => {
    const { user, handle, keyA } = await seedOwner();

    const result = await pick(user.id, handle, keyA, { now: JANUARY_10_2027 });

    expect(result).toEqual({ gotyKey: keyA });
    const row = await storedRow(user.id);
    expect(row).toMatchObject({
      status: "CLOSED",
      closeSource: "READ",
      gotyKey: keyA,
    });
    expect(row?.content).toMatchObject({
      gotyCandidates: [keyA, expect.any(String)],
    });
  });

  it("changes and clears the pick without touching the frozen content", async () => {
    const { user, handle, keyA, keyB } = await seedOwner();
    await pick(user.id, handle, keyA, { now: JANUARY_10_2027 });
    const frozen = await storedRow(user.id);

    await pick(user.id, handle, keyB, { now: JANUARY_10_2027 });
    expect((await storedRow(user.id))?.gotyKey).toBe(keyB);

    await clearPick(user.id, handle, { now: JANUARY_10_2027 });
    const cleared = await storedRow(user.id);
    expect(cleared?.gotyKey).toBeNull();
    expect(cleared).toMatchObject({
      status: "CLOSED",
      content: frozen?.content,
      closedAt: frozen?.closedAt,
    });
  });

  it("validates against the frozen candidates, not the live library", async () => {
    const { user, handle, keyA } = await seedOwner();
    await pick(user.id, handle, keyA, { now: JANUARY_10_2027 });
    const lateGame = await createGame(db.prisma, { title: "Backdated" });
    await createNote(db.prisma, {
      userId: user.id,
      gameId: lateGame.id,
      content: "Written for 2026 after the close.",
      playedMinutes: 30,
      createdAt: new Date("2026-08-01T12:00:00.000Z"),
    });

    await expect(
      pick(user.id, handle, `lib:${lateGame.id}`, { now: JANUARY_10_2027 })
    ).rejects.toBeInstanceOf(ValidationError);

    expect((await storedRow(user.id))?.gotyKey).toBe(keyA);
  });
});

describe("setGameOfTheYearWorker: device and stored time zones disagree at the new year", () => {
  it("closes the year in the device time zone the request says it is over in", async () => {
    const kiritimati = "Pacific/Kiritimati";
    const newYearInKiritimatiOnly = new Date("2026-12-31T10:30:00.000Z");
    const { user, handle, keyA } = await seedOwner({
      timeZone: "America/Los_Angeles",
    });

    const result = await setGameOfTheYearWorker(
      user.id,
      { handle, year: YEAR, gameKey: keyA },
      { timeZone: kiritimati, now: newYearInKiritimatiOnly }
    );

    expect(result).toEqual({ gotyKey: keyA });
    expect(await storedRow(user.id)).toMatchObject({
      status: "CLOSED",
      timeZone: kiritimati,
      gotyKey: keyA,
    });
  });
});
