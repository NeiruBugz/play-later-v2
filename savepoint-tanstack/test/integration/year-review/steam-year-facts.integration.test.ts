/**
 * Integration tests for the Steam part of the year in review (spec 033,
 * functional spec 2.9, tech sections 2.1 and 2.3).
 *
 * Contract: Steam facts come from the history tables, bucketed in the person's
 * local calendar. A last-played date counts only when it was recorded before
 * the year ended, an appid merges into the library game it is matched to (or
 * stays an "on Steam" game of its own), and Steam shows only while an account
 * is connected. A closed recap keeps whatever it froze.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { closeYearReview } from "@/entities/year-review/api/close-year-review.server";
import { loadYearFacts } from "@/entities/year-review/api/load-year-facts.server";
import { readClosedYearReview } from "@/entities/year-review/api/read-closed-year-review.server";
import { buildYearReview } from "@/entities/year-review/model/build-year-review";

import {
  createGame,
  createImportedGame,
  createImportJob,
  createLibraryItem,
  createSteamAchievementUnlock,
  createSteamLastPlayed,
  createSteamPlaytimeDelta,
  createUser,
} from "../../factories/db.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";

const YEAR = 2026;
const OPEN_AS_OF = new Date("2026-12-15T12:00:00.000Z");
const JANUARY_10_2027 = new Date("2027-01-10T12:00:00.000Z");

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("steam_year_facts");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

function createConnectedUser() {
  return createUser(db.prisma, {
    steamId64: "76561198000000000",
    timeZone: "UTC",
  });
}

async function createLibrarySteamGame(userId: string, appId: string) {
  const game = await createGame(db.prisma, { title: `Library ${appId}` });
  await createLibraryItem(db.prisma, {
    userId,
    gameId: game.id,
    status: "WANT",
  });
  await createImportedGame(db.prisma, {
    userId,
    storefrontGameId: appId,
    name: `Steam name ${appId}`,
    gameId: game.id,
  });
  return game;
}

function loadFacts(userId: string, timeZone = "UTC", year = YEAR) {
  return loadYearFacts({ userId, year, timeZone });
}

function buildAsOpen(facts: Awaited<ReturnType<typeof loadFacts>>) {
  return buildYearReview(facts, {
    year: YEAR,
    timeZone: "UTC",
    eveningMinutes: 105,
    asOf: OPEN_AS_OF,
  });
}

describe("Steam facts: played on Steam", () => {
  it("shows a library game last played on October 12 under October as played on Steam, and counts it as played", async () => {
    const user = await createConnectedUser();
    const game = await createLibrarySteamGame(user.id, "1001");
    await createSteamLastPlayed(db.prisma, {
      userId: user.id,
      storefrontGameId: "1001",
      playedAt: new Date("2026-10-12T15:00:00.000Z"),
      createdAt: new Date("2026-10-20T10:00:00.000Z"),
    });

    const facts = await loadFacts(user.id);
    const content = buildAsOpen(facts);

    expect(facts.steam.played).toEqual([
      {
        appId: "1001",
        gameId: game.id,
        localMonth: 10,
        localDay: "2026-10-12",
      },
    ]);
    const october = content.months.find(({ month }) => month === 10);
    expect(october?.rows).toEqual([
      {
        gameKey: `lib:${game.id}`,
        parts: [{ type: "steamPlayed" }],
        notes: [],
      },
    ]);
    expect(content.numbers.gamesPlayed).toBe(1);
    expect(content.games[`lib:${game.id}`]).toMatchObject({
      kind: "library",
      title: `Library 1001`,
    });
  });

  it("keeps a November 18 play after the game was played again on February 3, 2027", async () => {
    const user = await createConnectedUser();
    await createLibrarySteamGame(user.id, "1002");
    await createSteamLastPlayed(db.prisma, {
      userId: user.id,
      storefrontGameId: "1002",
      playedAt: new Date("2026-11-18T19:00:00.000Z"),
      createdAt: new Date("2026-11-20T10:00:00.000Z"),
    });
    await createSteamLastPlayed(db.prisma, {
      userId: user.id,
      storefrontGameId: "1002",
      playedAt: new Date("2027-02-03T19:00:00.000Z"),
      createdAt: new Date("2027-02-03T20:00:00.000Z"),
    });

    const facts2026 = await loadFacts(user.id);
    const facts2027 = await loadFacts(user.id, "UTC", 2027);

    expect(facts2026.steam.played.map(({ localDay }) => localDay)).toEqual([
      "2026-11-18",
    ]);
    expect(facts2027.steam.played.map(({ localDay }) => localDay)).toEqual([
      "2027-02-03",
    ]);
  });

  it("leaves out a date recorded only after the year ended, in this year and every other", async () => {
    const user = await createConnectedUser();
    await createLibrarySteamGame(user.id, "1003");
    await createSteamLastPlayed(db.prisma, {
      userId: user.id,
      storefrontGameId: "1003",
      playedAt: new Date("2026-12-30T19:00:00.000Z"),
      createdAt: new Date("2027-01-03T10:00:00.000Z"),
    });

    const facts2026 = await loadFacts(user.id);
    const facts2027 = await loadFacts(user.id, "UTC", 2027);

    expect(facts2026.steam.played).toEqual([]);
    expect(facts2027.steam.played).toEqual([]);
  });

  it("uses the local calendar for the cut-off and the month", async () => {
    const user = await createConnectedUser();
    await createLibrarySteamGame(user.id, "1004");
    await createSteamLastPlayed(db.prisma, {
      userId: user.id,
      storefrontGameId: "1004",
      playedAt: new Date("2026-12-31T20:00:00.000Z"),
      createdAt: new Date("2026-12-31T21:00:00.000Z"),
    });

    const inLosAngeles = await loadFacts(user.id, "America/Los_Angeles");
    const inKiritimati = await loadFacts(user.id, "Pacific/Kiritimati");

    expect(inLosAngeles.steam.played).toEqual([
      expect.objectContaining({ localMonth: 12, localDay: "2026-12-31" }),
    ]);
    expect(inKiritimati.steam.played).toEqual([]);
  });

  it("returns one fact when several recorded dates fall on the same local day", async () => {
    const user = await createConnectedUser();
    await createLibrarySteamGame(user.id, "1005");
    for (const hour of ["09", "18"]) {
      await createSteamLastPlayed(db.prisma, {
        userId: user.id,
        storefrontGameId: "1005",
        playedAt: new Date(`2026-05-05T${hour}:00:00.000Z`),
        createdAt: new Date("2026-05-06T10:00:00.000Z"),
      });
    }

    const facts = await loadFacts(user.id);

    expect(facts.steam.played).toHaveLength(1);
  });

  it("leaves out another person's history", async () => {
    const user = await createConnectedUser();
    const stranger = await createConnectedUser();
    await createLibrarySteamGame(stranger.id, "1006");
    await createSteamLastPlayed(db.prisma, {
      userId: stranger.id,
      storefrontGameId: "1006",
      playedAt: new Date("2026-05-05T09:00:00.000Z"),
    });

    const facts = await loadFacts(user.id);

    expect(facts.steam.played).toEqual([]);
  });
});

describe("Steam facts: Steam hours", () => {
  it("counts a December 10 increase toward December, as raw minutes on the library game", async () => {
    const user = await createConnectedUser();
    const game = await createLibrarySteamGame(user.id, "2001");
    await createSteamPlaytimeDelta(db.prisma, {
      userId: user.id,
      storefrontGameId: "2001",
      minutes: 720,
      recordedAt: new Date("2026-12-10T12:00:00.000Z"),
    });

    const facts = await loadFacts(user.id);
    const content = buildAsOpen(facts);

    expect(facts.steam.minutes).toEqual([
      {
        appId: "2001",
        gameId: game.id,
        localMonth: 12,
        localDay: "2026-12-10",
        minutes: 720,
      },
    ]);
    expect(content.months.find(({ month }) => month === 12)?.rows).toEqual([
      {
        gameKey: `lib:${game.id}`,
        parts: [{ type: "steamMinutes", minutes: 720 }],
        notes: [],
      },
    ]);
    expect(content.numbers.minutesPlayed).toBe(720);
  });

  it("adds the syncs of one local day and keeps another day apart", async () => {
    const user = await createConnectedUser();
    await createLibrarySteamGame(user.id, "2002");
    for (const [recordedAt, minutes] of [
      ["2026-03-02T08:00:00.000Z", 30],
      ["2026-03-02T20:00:00.000Z", 45],
      ["2026-03-09T20:00:00.000Z", 60],
    ] as const) {
      await createSteamPlaytimeDelta(db.prisma, {
        userId: user.id,
        storefrontGameId: "2002",
        minutes,
        recordedAt: new Date(recordedAt),
      });
    }

    const facts = await loadFacts(user.id);

    expect(
      facts.steam.minutes.map(({ localDay, minutes }) => [localDay, minutes])
    ).toEqual([
      ["2026-03-02", 75],
      ["2026-03-09", 60],
    ]);
  });

  it("buckets a sync into the local month and leaves out syncs of other years", async () => {
    const user = await createConnectedUser();
    await createLibrarySteamGame(user.id, "2003");
    await createSteamPlaytimeDelta(db.prisma, {
      userId: user.id,
      storefrontGameId: "2003",
      minutes: 50,
      recordedAt: new Date("2026-04-01T03:30:00.000Z"),
    });
    await createSteamPlaytimeDelta(db.prisma, {
      userId: user.id,
      storefrontGameId: "2003",
      minutes: 99,
      recordedAt: new Date("2027-01-03T10:00:00.000Z"),
    });

    const facts = await loadFacts(user.id, "America/New_York");

    expect(facts.steam.minutes).toEqual([
      expect.objectContaining({
        localMonth: 3,
        localDay: "2026-03-31",
        minutes: 50,
      }),
    ]);
  });
});

describe("Steam facts: library and off-library games", () => {
  it("lists a Steam game outside the library under September with its Steam name, no slug and no cover", async () => {
    const user = await createConnectedUser();
    await createImportedGame(db.prisma, {
      userId: user.id,
      storefrontGameId: "3001",
      name: "Off Library Game",
    });
    await createSteamLastPlayed(db.prisma, {
      userId: user.id,
      storefrontGameId: "3001",
      playedAt: new Date("2026-09-05T15:00:00.000Z"),
      createdAt: new Date("2026-09-06T10:00:00.000Z"),
    });

    const facts = await loadFacts(user.id);
    const content = buildAsOpen(facts);

    expect(facts.steam.played).toEqual([
      {
        appId: "3001",
        gameId: null,
        localMonth: 9,
        localDay: "2026-09-05",
      },
    ]);
    expect(facts.steam.offLibraryTitles).toEqual({
      "3001": "Off Library Game",
    });
    expect(content.games["steam:3001"]).toEqual({
      kind: "steam",
      title: "Off Library Game",
      tint: null,
    });
    expect(content.months.find(({ month }) => month === 9)?.rows).toEqual([
      { gameKey: "steam:3001", parts: [{ type: "steamPlayed" }], notes: [] },
    ]);
    expect(content.numbers.gamesPlayed).toBe(1);
  });

  it("treats a matched game that is not in the library as outside it", async () => {
    const user = await createConnectedUser();
    const matchedOnly = await createGame(db.prisma);
    await createImportedGame(db.prisma, {
      userId: user.id,
      storefrontGameId: "3002",
      name: "Matched Only",
      gameId: matchedOnly.id,
    });
    await createSteamPlaytimeDelta(db.prisma, {
      userId: user.id,
      storefrontGameId: "3002",
      minutes: 300,
      recordedAt: new Date("2026-06-01T12:00:00.000Z"),
    });

    const facts = await loadFacts(user.id);

    expect(facts.steam.minutes).toEqual([
      expect.objectContaining({ appId: "3002", gameId: null }),
    ]);
    expect(facts.steam.offLibraryTitles).toEqual({ "3002": "Matched Only" });
    expect(facts.games[matchedOnly.id]).toBeUndefined();
  });

  it("counts a dismissed Steam game", async () => {
    const user = await createConnectedUser();
    await createImportedGame(db.prisma, {
      userId: user.id,
      storefrontGameId: "3003",
      name: "Dismissed",
      igdbMatchStatus: "IGNORED",
    });
    await createSteamLastPlayed(db.prisma, {
      userId: user.id,
      storefrontGameId: "3003",
      playedAt: new Date("2026-07-07T12:00:00.000Z"),
    });

    const facts = await loadFacts(user.id);

    expect(facts.steam.offLibraryTitles).toEqual({ "3003": "Dismissed" });
    expect(facts.steam.played).toHaveLength(1);
  });

  it("gives metadata for a library game that appears only through Steam", async () => {
    const user = await createConnectedUser();
    const game = await createLibrarySteamGame(user.id, "3004");
    await createSteamLastPlayed(db.prisma, {
      userId: user.id,
      storefrontGameId: "3004",
      playedAt: new Date("2026-02-02T12:00:00.000Z"),
    });

    const facts = await loadFacts(user.id);

    expect(facts.games[game.id]).toMatchObject({ title: "Library 3004" });
  });
});

describe("Steam facts: connected only", () => {
  async function seedSteamHistory(userId: string) {
    await createLibrarySteamGame(userId, "4001");
    await createSteamLastPlayed(db.prisma, {
      userId,
      storefrontGameId: "4001",
      playedAt: new Date("2026-10-12T15:00:00.000Z"),
      createdAt: new Date("2026-10-20T10:00:00.000Z"),
    });
    await createSteamPlaytimeDelta(db.prisma, {
      userId,
      storefrontGameId: "4001",
      minutes: 120,
      recordedAt: new Date("2026-10-20T10:00:00.000Z"),
    });
  }

  it("reports Steam as connected and returns its facts while an account is set", async () => {
    const user = await createConnectedUser();
    await seedSteamHistory(user.id);

    const facts = await loadFacts(user.id);

    expect(facts.steam.connected).toBe(true);
    expect(facts.steam.played).toHaveLength(1);
    expect(facts.steam.minutes).toHaveLength(1);
  });

  it("hides Steam in the open recap after a disconnect, history rows kept", async () => {
    const user = await createConnectedUser();
    await seedSteamHistory(user.id);
    await db.prisma.user.update({
      where: { id: user.id },
      data: { steamId64: null },
    });

    const facts = await loadFacts(user.id);
    const content = buildAsOpen(facts);

    expect(facts.steam).toEqual({
      connected: false,
      played: [],
      minutes: [],
      achievements: [],
      achievementsPrivate: false,
      offLibraryTitles: {},
    });
    expect(content.steamConnected).toBe(false);
    expect(content.months).toEqual([]);
    expect(content.numbers).toEqual({});
    expect(
      await db.prisma.steamLastPlayed.count({ where: { userId: user.id } })
    ).toBe(1);
  });

  it("shows no Steam for a person who never connected", async () => {
    const user = await createUser(db.prisma, { timeZone: "UTC" });

    const facts = await loadFacts(user.id);

    expect(facts.steam.connected).toBe(false);
  });
});

describe("Steam facts: achievements", () => {
  const SYNC_AT = new Date("2026-11-01T10:00:00.000Z");

  async function unlock(
    userId: string,
    appId: string,
    unlockedAt: string,
    createdAt = "2026-11-01T10:00:00.000Z"
  ) {
    await createSteamAchievementUnlock(db.prisma, {
      userId,
      storefrontGameId: appId,
      unlockedAt: new Date(unlockedAt),
      createdAt: new Date(createdAt),
    });
  }

  it("shows 5 achievements unlocked on June 10 under June on the library game, and in the numbers", async () => {
    const user = await createConnectedUser();
    const game = await createLibrarySteamGame(user.id, "6001");
    for (const hour of ["09", "10", "11", "12", "13"]) {
      await unlock(user.id, "6001", `2026-06-10T${hour}:00:00.000Z`);
    }
    await createImportJob(db.prisma, {
      userId: user.id,
      status: "FINISHED",
      createdAt: SYNC_AT,
      achievementsReadable: null,
    });

    const facts = await loadFacts(user.id);
    const content = buildAsOpen(facts);

    expect(facts.steam.achievements).toEqual([
      {
        appId: "6001",
        gameId: game.id,
        localMonth: 6,
        localDay: "2026-06-10",
        count: 5,
      },
    ]);
    expect(facts.steam.achievementsPrivate).toBe(false);
    expect(content.months.find(({ month }) => month === 6)?.rows).toEqual([
      {
        gameKey: `lib:${game.id}`,
        parts: [{ type: "achievements", count: 5 }],
        notes: [],
      },
    ]);
    expect(content.numbers.achievements).toBe(5);
    expect(content.achievementsPrivate).toBe(false);
  });

  it("lists an off-library game with achievements as an on-Steam game with its Steam name", async () => {
    const user = await createConnectedUser();
    await createImportedGame(db.prisma, {
      userId: user.id,
      storefrontGameId: "6002",
      name: "Off Library Achiever",
    });
    await unlock(user.id, "6002", "2026-09-05T12:00:00.000Z");

    const content = buildAsOpen(await loadFacts(user.id));

    expect(content.games["steam:6002"]).toEqual({
      kind: "steam",
      title: "Off Library Achiever",
      tint: null,
    });
    expect(content.months.find(({ month }) => month === 9)?.rows).toEqual([
      {
        gameKey: "steam:6002",
        parts: [{ type: "achievements", count: 1 }],
        notes: [],
      },
    ]);
  });

  it("buckets by local day and leaves out other years and other people", async () => {
    const user = await createConnectedUser();
    const stranger = await createConnectedUser();
    await createLibrarySteamGame(user.id, "6003");
    await unlock(user.id, "6003", "2026-04-01T03:30:00.000Z");
    await unlock(user.id, "6003", "2027-01-03T10:00:00.000Z");
    await unlock(user.id, "6003", "2025-12-31T10:00:00.000Z");
    await unlock(stranger.id, "6003", "2026-04-01T03:30:00.000Z");

    const facts = await loadFacts(user.id, "America/New_York");

    expect(facts.steam.achievements).toEqual([
      expect.objectContaining({
        localMonth: 3,
        localDay: "2026-03-31",
        count: 1,
      }),
    ]);
  });

  it("drops the figure and sets the private flag when game details were private at the latest sync of the year", async () => {
    const user = await createConnectedUser();
    await createLibrarySteamGame(user.id, "6004");
    await unlock(user.id, "6004", "2026-06-10T12:00:00.000Z");
    await createImportJob(db.prisma, {
      userId: user.id,
      status: "FINISHED",
      createdAt: SYNC_AT,
      achievementsReadable: false,
    });

    const facts = await loadFacts(user.id);
    const content = buildAsOpen(facts);

    expect(facts.steam.achievementsPrivate).toBe(true);
    expect(content.achievementsPrivate).toBe(true);
    expect(content.numbers.achievements).toBeUndefined();
    expect(content.months).toEqual([]);
  });

  it("is no longer private when a later sync of the year was readable", async () => {
    const user = await createConnectedUser();
    await createLibrarySteamGame(user.id, "6005");
    await unlock(user.id, "6005", "2026-06-10T12:00:00.000Z");
    await createImportJob(db.prisma, {
      userId: user.id,
      status: "FINISHED",
      createdAt: SYNC_AT,
      achievementsReadable: false,
    });
    await createImportJob(db.prisma, {
      userId: user.id,
      status: "FINISHED",
      createdAt: new Date("2026-12-01T10:00:00.000Z"),
      achievementsReadable: null,
    });

    const facts = await loadFacts(user.id);

    expect(facts.steam.achievementsPrivate).toBe(false);
    expect(facts.steam.achievements).toHaveLength(1);
  });

  it("ignores a private sync of another year, another storefront or another person", async () => {
    const user = await createConnectedUser();
    const stranger = await createConnectedUser();
    await createLibrarySteamGame(user.id, "6006");
    await unlock(user.id, "6006", "2026-06-10T12:00:00.000Z");
    await createImportJob(db.prisma, {
      userId: user.id,
      status: "FINISHED",
      createdAt: new Date("2027-01-04T10:00:00.000Z"),
      achievementsReadable: false,
    });
    await createImportJob(db.prisma, {
      userId: user.id,
      status: "FINISHED",
      storefront: "XBOX",
      createdAt: SYNC_AT,
      achievementsReadable: false,
    });
    await createImportJob(db.prisma, {
      userId: stranger.id,
      status: "FINISHED",
      createdAt: SYNC_AT,
      achievementsReadable: false,
    });

    const facts = await loadFacts(user.id);

    expect(facts.steam.achievementsPrivate).toBe(false);
    expect(facts.steam.achievements).toHaveLength(1);
  });

  it("leaves out an unlock recorded only after the year ended, in this year and every other", async () => {
    const user = await createConnectedUser();
    await createLibrarySteamGame(user.id, "6007");
    await unlock(
      user.id,
      "6007",
      "2026-12-30T19:00:00.000Z",
      "2027-01-03T10:00:00.000Z"
    );

    const facts2026 = await loadFacts(user.id);
    const facts2027 = await loadFacts(user.id, "UTC", 2027);

    expect(facts2026.steam.achievements).toEqual([]);
    expect(facts2027.steam.achievements).toEqual([]);
  });

  it("keeps a December 30 unlock recorded before year end and leaves out one first synced on January 3 from the closed 2026 recap", async () => {
    const user = await createConnectedUser();
    await createLibrarySteamGame(user.id, "6008");
    await unlock(
      user.id,
      "6008",
      "2026-12-30T19:00:00.000Z",
      "2027-01-03T10:00:00.000Z"
    );
    await unlock(
      user.id,
      "6008",
      "2026-06-10T19:00:00.000Z",
      "2026-11-01T10:00:00.000Z"
    );

    await closeYearReview({
      userId: user.id,
      year: YEAR,
      source: "SCHEDULED",
      now: JANUARY_10_2027,
    });
    const closed = await readClosedYearReview(user.id, YEAR);

    expect(closed?.content.numbers.achievements).toBe(1);
    expect(
      closed?.content.months.find(({ month }) => month === 12)
    ).toBeUndefined();
  });

  it("keeps the frozen achievements after Steam is disconnected", async () => {
    const user = await createConnectedUser();
    await createLibrarySteamGame(user.id, "6009");
    await unlock(user.id, "6009", "2026-06-10T12:00:00.000Z");
    await closeYearReview({
      userId: user.id,
      year: YEAR,
      source: "SCHEDULED",
      now: JANUARY_10_2027,
    });

    await db.prisma.user.update({
      where: { id: user.id },
      data: { steamId64: null },
    });
    const closed = await readClosedYearReview(user.id, YEAR);

    expect(closed?.content.numbers.achievements).toBe(1);
  });

  it("shows no achievements once Steam is disconnected in the open recap", async () => {
    const user = await createConnectedUser();
    await createLibrarySteamGame(user.id, "6010");
    await unlock(user.id, "6010", "2026-06-10T12:00:00.000Z");
    await db.prisma.user.update({
      where: { id: user.id },
      data: { steamId64: null },
    });

    const content = buildAsOpen(await loadFacts(user.id));

    expect(content.numbers.achievements).toBeUndefined();
    expect(content.achievementsPrivate).toBe(false);
  });

  it("closes a private year with the flag frozen and no figure", async () => {
    const user = await createConnectedUser();
    await createLibrarySteamGame(user.id, "6011");
    await unlock(user.id, "6011", "2026-06-10T12:00:00.000Z");
    await createImportJob(db.prisma, {
      userId: user.id,
      status: "FINISHED",
      createdAt: SYNC_AT,
      achievementsReadable: false,
    });
    await closeYearReview({
      userId: user.id,
      year: YEAR,
      source: "SCHEDULED",
      now: JANUARY_10_2027,
    });

    const closed = await readClosedYearReview(user.id, YEAR);

    expect(closed?.content.achievementsPrivate).toBe(true);
    expect(closed?.content.numbers.achievements).toBeUndefined();
  });
});

describe("Steam in a closed recap", () => {
  it("keeps the frozen Steam figures after Steam is disconnected", async () => {
    const user = await createConnectedUser();
    await createLibrarySteamGame(user.id, "5001");
    await createSteamLastPlayed(db.prisma, {
      userId: user.id,
      storefrontGameId: "5001",
      playedAt: new Date("2026-10-12T15:00:00.000Z"),
      createdAt: new Date("2026-10-20T10:00:00.000Z"),
    });
    await createSteamPlaytimeDelta(db.prisma, {
      userId: user.id,
      storefrontGameId: "5001",
      minutes: 180,
      recordedAt: new Date("2026-10-20T10:00:00.000Z"),
    });
    await createImportedGame(db.prisma, {
      userId: user.id,
      storefrontGameId: "5002",
      name: "Off Library Frozen",
    });
    await createSteamLastPlayed(db.prisma, {
      userId: user.id,
      storefrontGameId: "5002",
      playedAt: new Date("2026-09-05T15:00:00.000Z"),
      createdAt: new Date("2026-09-06T10:00:00.000Z"),
    });
    await closeYearReview({
      userId: user.id,
      year: YEAR,
      source: "SCHEDULED",
      now: JANUARY_10_2027,
    });

    await db.prisma.user.update({
      where: { id: user.id },
      data: { steamId64: null },
    });
    await db.prisma.steamLastPlayed.deleteMany({ where: { userId: user.id } });
    const closed = await readClosedYearReview(user.id, YEAR);

    expect(closed?.content.steamConnected).toBe(true);
    expect(closed?.content.games["steam:5002"]).toMatchObject({
      kind: "steam",
      title: "Off Library Frozen",
    });
    expect(closed?.content.numbers).toMatchObject({
      gamesPlayed: 2,
      minutesPlayed: 180,
    });
    expect(
      closed?.content.months.find(({ month }) => month === 10)?.rows[0]?.parts
    ).toEqual([
      { type: "steamMinutes", minutes: 180 },
      { type: "steamPlayed" },
    ]);
  });
});
