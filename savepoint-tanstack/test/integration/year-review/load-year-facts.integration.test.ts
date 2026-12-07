/**
 * Integration tests for loadYearFacts (spec 033, tech section 2.3).
 *
 * Contract: Postgres decides which rows fall in the person's local year and
 * which local month and day each one lands on. The cases below pick instants
 * whose UTC year or month differs from the local one, so a loader that
 * bucketed in UTC would return the wrong rows.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { loadYearFacts } from "@/entities/year-review/api/load-year-facts.server";

import {
  createGame,
  createLibraryItem,
  createNote,
  createPlay,
  createUser,
} from "../../factories/db.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("load_year_facts");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

async function createUserWithGame() {
  const user = await createUser(db.prisma);
  const game = await createGame(db.prisma);
  return { user, game };
}

async function writeSession({
  userId,
  gameId,
  at,
}: {
  userId: string;
  gameId: string;
  at: string;
}) {
  return createNote(db.prisma, {
    userId,
    gameId,
    playedMinutes: 90,
    createdAt: new Date(at),
  });
}

describe("loadYearFacts: notes and sessions follow the local calendar", () => {
  it("counts a 23:30 Dec 31 session in Pacific/Kiritimati and America/Los_Angeles, and not the 00:30 Jan 1 one", async () => {
    const { user, game } = await createUserWithGame();
    const kiritimatiLastEvening = await writeSession({
      userId: user.id,
      gameId: game.id,
      at: "2026-12-31T09:30:00.000Z",
    });
    const kiritimatiNextYear = await writeSession({
      userId: user.id,
      gameId: game.id,
      at: "2026-12-31T10:30:00.000Z",
    });

    const facts = await loadYearFacts({
      userId: user.id,
      year: 2026,
      timeZone: "Pacific/Kiritimati",
    });

    const ids = facts.notes.map((note) => note.id);
    expect(ids).toContain(kiritimatiLastEvening.id);
    expect(ids).not.toContain(kiritimatiNextYear.id);
    expect(
      facts.notes.find((note) => note.id === kiritimatiLastEvening.id)
    ).toMatchObject({ localMonth: 12, localDay: "2026-12-31" });
  });

  it("counts a 23:30 Dec 31 session in America/Los_Angeles that is already Jan 1 in UTC", async () => {
    const { user, game } = await createUserWithGame();
    const lastEvening = await writeSession({
      userId: user.id,
      gameId: game.id,
      at: "2027-01-01T07:30:00.000Z",
    });
    const nextYear = await writeSession({
      userId: user.id,
      gameId: game.id,
      at: "2027-01-01T08:30:00.000Z",
    });
    const previousYearEvening = await writeSession({
      userId: user.id,
      gameId: game.id,
      at: "2026-01-01T07:30:00.000Z",
    });

    const facts = await loadYearFacts({
      userId: user.id,
      year: 2026,
      timeZone: "America/Los_Angeles",
    });

    const ids = facts.notes.map((note) => note.id);
    expect(ids).toContain(lastEvening.id);
    expect(ids).not.toContain(nextYear.id);
    expect(ids).not.toContain(previousYearEvening.id);
    expect(
      facts.notes.find((note) => note.id === lastEvening.id)
    ).toMatchObject({ localMonth: 12, localDay: "2026-12-31" });
  });

  it("buckets across a DST month boundary in America/New_York", async () => {
    const { user, game } = await createUserWithGame();
    const aprilFirstAfterMidnight = await writeSession({
      userId: user.id,
      gameId: game.id,
      at: "2026-04-01T04:30:00.000Z",
    });
    const marchLastEvening = await writeSession({
      userId: user.id,
      gameId: game.id,
      at: "2026-04-01T03:30:00.000Z",
    });

    const facts = await loadYearFacts({
      userId: user.id,
      year: 2026,
      timeZone: "America/New_York",
    });

    const byId = new Map(facts.notes.map((note) => [note.id, note]));
    expect(byId.get(aprilFirstAfterMidnight.id)).toMatchObject({
      localMonth: 4,
      localDay: "2026-04-01",
    });
    expect(byId.get(marchLastEvening.id)).toMatchObject({
      localMonth: 3,
      localDay: "2026-03-31",
    });
  });

  it("returns note fields, orders by time, and leaves out other people's and out-of-year notes", async () => {
    const { user, game } = await createUserWithGame();
    const { user: stranger } = await createUserWithGame();
    const stayed = await createNote(db.prisma, {
      userId: user.id,
      gameId: game.id,
      content: "It stayed with me.",
      prompt: "STAYED",
      createdAt: new Date("2026-08-20T18:00:00.000Z"),
    });
    const session = await createNote(db.prisma, {
      userId: user.id,
      gameId: null,
      content: "Evening session",
      playedMinutes: 45,
      createdAt: new Date("2026-02-03T20:00:00.000Z"),
    });
    await createNote(db.prisma, {
      userId: user.id,
      createdAt: new Date("2025-12-31T23:59:59.000Z"),
    });
    await createNote(db.prisma, {
      userId: stranger.id,
      createdAt: new Date("2026-06-01T12:00:00.000Z"),
    });

    const facts = await loadYearFacts({
      userId: user.id,
      year: 2026,
      timeZone: "UTC",
    });

    expect(facts.notes).toEqual([
      {
        id: session.id,
        gameId: null,
        localMonth: 2,
        localDay: "2026-02-03",
        playedMinutes: 45,
        prompt: null,
        text: "Evening session",
      },
      {
        id: stayed.id,
        gameId: game.id,
        localMonth: 8,
        localDay: "2026-08-20",
        playedMinutes: null,
        prompt: "STAYED",
        text: "It stayed with me.",
      },
    ]);
  });

  it("falls back to UTC for an unknown time zone", async () => {
    const { user, game } = await createUserWithGame();
    const note = await writeSession({
      userId: user.id,
      gameId: game.id,
      at: "2026-06-15T12:00:00.000Z",
    });

    const facts = await loadYearFacts({
      userId: user.id,
      year: 2026,
      timeZone: "Not/AZone",
    });

    expect(facts.notes.map(({ id }) => id)).toEqual([note.id]);
  });
});

describe("loadYearFacts: plays", () => {
  it("includes a play carried over from the previous year that is still open", async () => {
    const { user, game } = await createUserWithGame();
    const item = await createLibraryItem(db.prisma, {
      userId: user.id,
      gameId: game.id,
      status: "PLAYING",
      withOpenPlay: false,
    });
    await createPlay(db.prisma, {
      libraryItemId: item.id,
      startedAt: new Date("2025-11-10T12:00:00.000Z"),
    });

    const facts = await loadYearFacts({
      userId: user.id,
      year: 2026,
      timeZone: "UTC",
    });

    expect(facts.plays).toEqual([
      {
        libraryItemId: String(item.id),
        gameId: game.id,
        startedInYear: false,
        startedLocalMonth: null,
        startedLocalDay: null,
        carriedOver: true,
      },
    ]);
  });

  it("marks a play started in the year with its local month, and keeps one that ended exactly at the year start", async () => {
    const { user, game } = await createUserWithGame();
    const { game: endedGame } = await createUserWithGame();
    const { game: otherGame } = await createUserWithGame();
    const startedItem = await createLibraryItem(db.prisma, {
      userId: user.id,
      gameId: game.id,
      status: "PLAYING",
      withOpenPlay: false,
    });
    await createPlay(db.prisma, {
      libraryItemId: startedItem.id,
      startedAt: new Date("2026-04-01T04:30:00.000Z"),
    });
    const endedItem = await createLibraryItem(db.prisma, {
      userId: user.id,
      gameId: endedGame.id,
      status: "DONE",
    });
    await createPlay(db.prisma, {
      libraryItemId: endedItem.id,
      startedAt: new Date("2025-12-01T12:00:00.000Z"),
      finishedAt: new Date("2026-01-01T00:00:00.000Z"),
    });
    const outsideItem = await createLibraryItem(db.prisma, {
      userId: user.id,
      gameId: otherGame.id,
      status: "DONE",
    });
    await createPlay(db.prisma, {
      libraryItemId: outsideItem.id,
      startedAt: new Date("2025-05-01T12:00:00.000Z"),
      finishedAt: new Date("2025-12-31T23:59:59.000Z"),
    });
    await createPlay(db.prisma, {
      libraryItemId: outsideItem.id,
      startedAt: new Date("2027-01-01T00:00:00.000Z"),
    });

    const facts = await loadYearFacts({
      userId: user.id,
      year: 2026,
      timeZone: "UTC",
    });

    expect(facts.plays).toEqual([
      {
        libraryItemId: String(endedItem.id),
        gameId: endedGame.id,
        startedInYear: false,
        startedLocalMonth: null,
        startedLocalDay: null,
        carriedOver: true,
      },
      {
        libraryItemId: String(startedItem.id),
        gameId: game.id,
        startedInYear: true,
        startedLocalMonth: 4,
        startedLocalDay: "2026-04-01",
        carriedOver: false,
      },
    ]);
  });

  it("buckets the start of a play into the local month", async () => {
    const { user, game } = await createUserWithGame();
    const item = await createLibraryItem(db.prisma, {
      userId: user.id,
      gameId: game.id,
      status: "PLAYING",
      withOpenPlay: false,
    });
    await createPlay(db.prisma, {
      libraryItemId: item.id,
      startedAt: new Date("2026-04-01T03:30:00.000Z"),
    });

    const facts = await loadYearFacts({
      userId: user.id,
      year: 2026,
      timeZone: "America/New_York",
    });

    expect(facts.plays).toEqual([
      expect.objectContaining({
        startedInYear: true,
        startedLocalMonth: 3,
        startedLocalDay: "2026-03-31",
      }),
    ]);
  });

  it("leaves out another person's plays", async () => {
    const { user, game } = await createUserWithGame();
    const { user: stranger, game: strangerGame } = await createUserWithGame();
    const strangerItem = await createLibraryItem(db.prisma, {
      userId: stranger.id,
      gameId: strangerGame.id,
      status: "PLAYING",
      withOpenPlay: false,
    });
    await createPlay(db.prisma, {
      libraryItemId: strangerItem.id,
      startedAt: new Date("2026-03-01T12:00:00.000Z"),
    });
    await createLibraryItem(db.prisma, {
      userId: user.id,
      gameId: game.id,
      status: "WANT",
    });

    const facts = await loadYearFacts({
      userId: user.id,
      year: 2026,
      timeZone: "UTC",
    });

    expect(facts.plays).toEqual([]);
  });
});

describe("loadYearFacts: done in the year", () => {
  it("returns games whose current status is Done with the latest status change in the year, in their local month with their ending", async () => {
    const { user, game } = await createUserWithGame();
    const { game: noEndingGame } = await createUserWithGame();
    const letGo = await createLibraryItem(db.prisma, {
      userId: user.id,
      gameId: game.id,
      status: "DONE",
      doneOutcome: "LET_GO",
      statusChangedAt: new Date("2027-01-01T07:30:00.000Z"),
    });
    const noEnding = await createLibraryItem(db.prisma, {
      userId: user.id,
      gameId: noEndingGame.id,
      status: "DONE",
      statusChangedAt: new Date("2026-04-01T04:30:00.000Z"),
    });

    const facts = await loadYearFacts({
      userId: user.id,
      year: 2026,
      timeZone: "America/Los_Angeles",
    });

    expect(facts.doneItems).toEqual([
      {
        libraryItemId: String(noEnding.id),
        gameId: noEndingGame.id,
        localMonth: 3,
        localDay: "2026-03-31",
        ending: null,
      },
      {
        libraryItemId: String(letGo.id),
        gameId: game.id,
        localMonth: 12,
        localDay: "2026-12-31",
        ending: "LET_GO",
      },
    ]);
  });

  it("uses the current status: a game moved from Done back to Playing is excluded", async () => {
    const { user, game } = await createUserWithGame();
    const { game: stillDoneGame } = await createUserWithGame();
    const { game: doneLastYearGame } = await createUserWithGame();
    const movedBack = await createLibraryItem(db.prisma, {
      userId: user.id,
      gameId: game.id,
      status: "DONE",
      doneOutcome: "FINISHED",
      statusChangedAt: new Date("2026-05-01T12:00:00.000Z"),
    });
    const stillDone = await createLibraryItem(db.prisma, {
      userId: user.id,
      gameId: stillDoneGame.id,
      status: "DONE",
      doneOutcome: "FINISHED",
      statusChangedAt: new Date("2026-05-01T12:00:00.000Z"),
    });
    await createLibraryItem(db.prisma, {
      userId: user.id,
      gameId: doneLastYearGame.id,
      status: "DONE",
      statusChangedAt: new Date("2025-12-31T23:00:00.000Z"),
    });

    await db.prisma.libraryItem.update({
      where: { id: movedBack.id },
      data: {
        status: "PLAYING",
        statusChangedAt: new Date("2026-06-01T12:00:00.000Z"),
      },
    });

    const facts = await loadYearFacts({
      userId: user.id,
      year: 2026,
      timeZone: "UTC",
    });

    expect(facts.doneItems.map(({ libraryItemId }) => libraryItemId)).toEqual([
      String(stillDone.id),
    ]);
  });
});

describe("loadYearFacts: game metadata", () => {
  it("returns title, slug, cover image id and tint for every game in plays, done items and notes, and none for a note without a game", async () => {
    const { user } = await createUserWithGame();
    const playedGame = await createGame(db.prisma, {
      title: "Played Game",
      slug: "played-game",
      coverImage: "co1abc",
      coverHue: 210,
      coverChroma: 0.12,
    });
    const doneGame = await createGame(db.prisma, {
      title: "Done Game",
      slug: "done-game",
      coverImage: "co2def",
    });
    const notedGame = await createGame(db.prisma, {
      title: "Noted Game",
      slug: "noted-game",
    });
    const untouchedGame = await createGame(db.prisma);
    const playedItem = await createLibraryItem(db.prisma, {
      userId: user.id,
      gameId: playedGame.id,
      status: "PLAYING",
      withOpenPlay: false,
    });
    await createPlay(db.prisma, {
      libraryItemId: playedItem.id,
      startedAt: new Date("2026-03-10T12:00:00.000Z"),
    });
    await createLibraryItem(db.prisma, {
      userId: user.id,
      gameId: doneGame.id,
      status: "DONE",
      statusChangedAt: new Date("2026-05-01T12:00:00.000Z"),
    });
    await createLibraryItem(db.prisma, {
      userId: user.id,
      gameId: untouchedGame.id,
      status: "WANT",
    });
    await createNote(db.prisma, {
      userId: user.id,
      gameId: notedGame.id,
      createdAt: new Date("2026-06-01T12:00:00.000Z"),
    });
    await createNote(db.prisma, {
      userId: user.id,
      gameId: null,
      createdAt: new Date("2026-06-02T12:00:00.000Z"),
    });

    const facts = await loadYearFacts({
      userId: user.id,
      year: 2026,
      timeZone: "UTC",
    });

    expect(facts.games).toEqual({
      [playedGame.id]: {
        title: "Played Game",
        slug: "played-game",
        coverImageId: "co1abc",
        tint: { hue: 210, chroma: 0.12 },
      },
      [doneGame.id]: {
        title: "Done Game",
        slug: "done-game",
        coverImageId: "co2def",
        tint: null,
      },
      [notedGame.id]: {
        title: "Noted Game",
        slug: "noted-game",
        coverImageId: null,
        tint: null,
      },
    });
  });

  it("returns an empty map when the year has no game activity", async () => {
    const { user } = await createUserWithGame();
    await createNote(db.prisma, {
      userId: user.id,
      gameId: null,
      createdAt: new Date("2026-06-02T12:00:00.000Z"),
    });

    const facts = await loadYearFacts({
      userId: user.id,
      year: 2026,
      timeZone: "UTC",
    });

    expect(facts.games).toEqual({});
  });
});

describe("loadYearFacts: transaction client", () => {
  it("runs on a transaction client passed in", async () => {
    const { user, game } = await createUserWithGame();
    const note = await writeSession({
      userId: user.id,
      gameId: game.id,
      at: "2026-09-09T09:00:00.000Z",
    });

    const facts = await db.prisma.$transaction((tx) =>
      loadYearFacts({ userId: user.id, year: 2026, timeZone: "UTC" }, tx)
    );

    expect(facts.notes.map(({ id }) => id)).toEqual([note.id]);
  });
});
