import { loadYearFacts as loadCoreYearFacts } from "@continue/core/analytics";
import { afterAll, beforeAll, expect, it } from "vitest";

import { loadYearFacts } from "@/entities/year-review/api/load-year-facts.server";

import {
  createGame,
  createNote,
  createSteamPlaytimeDelta,
  createUser,
} from "../factories/db.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../setup/isolated-db.ts";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("core_year");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

it("keeps each actor's journal and Steam minutes separate across local New Year", async () => {
  const instant = new Date("2027-01-01T00:15:00Z");
  const game = await createGame(db.prisma);
  async function seed(steamId64: string, minutes: number) {
    const { id: userId } = await createUser(db.prisma, { steamId64 });
    await createNote(db.prisma, {
      userId,
      gameId: game.id,
      content: "Session",
      playedMinutes: minutes,
      createdAt: instant,
    });
    await createSteamPlaytimeDelta(db.prisma, {
      userId,
      storefrontGameId: "2001",
      minutes: minutes + 5,
      recordedAt: instant,
    });
    return userId;
  }
  await seed("76561198000000000", 90);
  const owner = await seed("76561198000000001", 30);

  const coreOwner = await seed("76561198000000002", 30);
  for (const [timeZone, year, localDay] of [
    ["America/New_York", 2026, "2026-12-31"],
    ["UTC", 2027, "2027-01-01"],
    ["America/New_York", 2027, null],
    ["UTC", 2026, null],
  ] as const) {
    const facts = await loadYearFacts({ userId: owner, year, timeZone });
    const direct = await loadCoreYearFacts(db.prisma, {
      userId: coreOwner,
      year,
      timeZone,
    });
    const normalize = ({ notes, ...rest }: typeof facts) => ({
      ...rest,
      notes: notes.map((note) => ({ ...note, id: "session" })),
    });
    expect(normalize(direct)).toEqual(normalize(facts));
    expect(facts.notes).toMatchObject(
      localDay ? [{ localDay, playedMinutes: 30 }] : []
    );
    expect(facts.steam.minutes).toMatchObject(
      localDay ? [{ localDay, minutes: 35 }] : []
    );
  }
});
