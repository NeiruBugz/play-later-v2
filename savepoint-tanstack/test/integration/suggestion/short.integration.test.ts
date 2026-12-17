import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { SHORT_FOR_THE_PERSON } from "@/entities/suggestion/api/find-short-candidate.server";
import { resolveHomeSuggestions } from "@/entities/suggestion/api/resolve-home-suggestions.server";
import { SHORT_MAX_EVENINGS } from "@/entities/suggestion/model";
import {
  DEFAULT_EVENING_MINUTES,
  EVENING_MINUTES_CHOICES,
  formatEvenings,
} from "@/shared/lib/evenings";

import { Prisma } from "../../../shared/lib/prisma/client.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";
import {
  readDayMarker,
  readPickRows,
  seedGenre,
  seedLibraryGame,
  seedLikedGenre,
  seedPerson,
  seedTasteUser,
} from "./seed.ts";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("suggestion-short");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

const DAY_1 = "2026-12-10";
const DAY_2 = "2026-12-11";
const DAY_3 = "2026-12-12";
const DAY_4 = "2026-12-13";
const HOURS = 3600;
const SECONDS_PER_MINUTE = 60;

const addedInOrder = (position: number) => ({
  createdAt: new Date(Date.UTC(2026, 0, 1 + position)),
});

async function seedPersonWithTasteAnchor(
  eveningMinutes = DEFAULT_EVENING_MINUTES
) {
  const { userId, genre } = await seedTasteUser(db.prisma);
  await db.prisma.user.update({
    where: { id: userId },
    data: { eveningMinutes },
  });
  await seedLibraryGame(db.prisma, {
    userId,
    genreIds: [genre.id],
    title: "Taste anchor",
    timeToCreditsSeconds: 40 * HOURS,
  });
  return { userId, genre };
}

async function shortTitlesOn(userId: string, day: string) {
  const suggestions = await resolveHomeSuggestions(userId, day);
  return suggestions
    .filter(({ kind }) => kind === "SHORT")
    .map(({ game }) => game.title);
}

async function isSuggestedAsShort(
  seconds: number | null,
  eveningMinutes: number
) {
  const { userId } = await seedPersonWithTasteAnchor(eveningMinutes);
  await seedLibraryGame(db.prisma, {
    userId,
    title: "Candidate",
    timeToCreditsSeconds: seconds,
  });
  return (await shortTitlesOn(userId, DAY_1)).length === 1;
}

describe("the three-evening boundary", () => {
  it.each([
    { eveningMinutes: 105, seconds: 22_049, short: true },
    { eveningMinutes: 105, seconds: 22_050, short: false },
    { eveningMinutes: 60, seconds: 12_599, short: true },
    { eveningMinutes: 60, seconds: 12_600, short: false },
  ])(
    "given $seconds seconds at $eveningMinutes-minute evenings, short is $short",
    async ({ eveningMinutes, seconds, short }) => {
      expect(await isSuggestedAsShort(seconds, eveningMinutes)).toBe(short);
    }
  );

  it("measures a game against the person's own evening length", async () => {
    const sixHours = 6 * HOURS;

    expect(await isSuggestedAsShort(sixHours, 180)).toBe(true);
    expect(await isSuggestedAsShort(sixHours, 60)).toBe(false);
  });

  it.each([
    { name: "unknown", seconds: null },
    { name: "zero", seconds: 0 },
  ])("never qualifies a game whose length is $name", async ({ seconds }) => {
    expect(await isSuggestedAsShort(seconds, DEFAULT_EVENING_MINUTES)).toBe(
      false
    );
  });

  it("does not overflow on the largest stored length", async () => {
    expect(await isSuggestedAsShort(2_147_483_647, 360)).toBe(false);
  });
});

describe("the SQL predicate against formatEvenings", () => {
  const evenings = (seconds: number, eveningMinutes: number) =>
    formatEvenings(seconds, eveningMinutes);
  const isAtMostMaxEvenings = (seconds: number, eveningMinutes: number) => {
    const label = evenings(seconds, eveningMinutes)!;
    const count = label === "One evening" ? 1 : Number(label.split(" ")[1]);
    return count <= SHORT_MAX_EVENINGS;
  };

  function gridFor(eveningMinutes: number) {
    const eveningSeconds = eveningMinutes * SECONDS_PER_MINUTE;
    const boundaries = [1, 2, 3, 4, 5, 6].map(
      (n) => ((2 * n + 1) * eveningSeconds) / 2
    );
    return [
      ...new Set([
        1,
        59,
        ...boundaries.flatMap((edge) =>
          [-eveningSeconds, -1, 0, 1, eveningSeconds].map((offset) =>
            Math.floor(edge + offset)
          )
        ),
        2_147_483_647,
      ]),
    ].filter((seconds) => seconds > 0);
  }

  it.each(EVENING_MINUTES_CHOICES)(
    "agrees at every step around the boundaries of a %i-minute evening",
    async (eveningMinutes) => {
      const grid = gridFor(eveningMinutes);

      const rows = await db.prisma.$queryRaw<Array<{ seconds: number }>>(
        Prisma.sql`
          SELECT g."timeToCreditsSeconds" AS seconds
          FROM unnest(${grid}::int[]) AS g("timeToCreditsSeconds"),
            (SELECT ${eveningMinutes}::int AS "eveningMinutes") u
          WHERE ${SHORT_FOR_THE_PERSON}`
      );

      const sqlShort = new Set(rows.map(({ seconds }) => seconds));
      for (const seconds of grid) {
        expect(
          sqlShort.has(seconds),
          `${seconds}s at ${eveningMinutes} min`
        ).toBe(isAtMostMaxEvenings(seconds, eveningMinutes));
      }
    }
  );
});

describe("short games never carry the section alone", () => {
  describe("given only short games and no taste suggestion", () => {
    it("shows no section, writes no pick, and stays hidden all day", async () => {
      const user = await seedPerson(db.prisma);
      await seedLibraryGame(db.prisma, {
        userId: user.id,
        title: "Short",
        timeToCreditsSeconds: HOURS,
      });

      expect(await resolveHomeSuggestions(user.id, DAY_1)).toEqual([]);
      expect(await readDayMarker(db.prisma, user.id)).toEqual({
        day: DAY_1,
        sectionShown: false,
      });
      expect(await readPickRows(db.prisma, user.id)).toEqual([]);
    });

    it("stays hidden after a genre becomes highly rated, and appears the next day", async () => {
      const user = await seedPerson(db.prisma);
      await seedLibraryGame(db.prisma, {
        userId: user.id,
        title: "Short",
        timeToCreditsSeconds: HOURS,
      });
      expect(await resolveHomeSuggestions(user.id, DAY_1)).toEqual([]);

      const genre = await seedGenre(db.prisma, "Roguelike");
      await seedLikedGenre(db.prisma, user.id, genre.id, [9, 9, 9]);
      await seedLibraryGame(db.prisma, {
        userId: user.id,
        genreIds: [genre.id],
        title: "Roguelike pick",
        timeToCreditsSeconds: 40 * HOURS,
      });

      expect(await resolveHomeSuggestions(user.id, DAY_1)).toEqual([]);

      const nextDay = await resolveHomeSuggestions(user.id, DAY_2);
      expect(nextDay.map(({ kind, game }) => [kind, game.title])).toEqual([
        ["TASTE", "Roguelike pick"],
        ["SHORT", "Short"],
      ]);
    });
  });

  describe("given a taste suggestion and a short game", () => {
    it("lists the short game after the taste suggestion with its length", async () => {
      const { userId } = await seedPersonWithTasteAnchor();
      await seedLibraryGame(db.prisma, {
        userId,
        title: "Short",
        timeToCreditsSeconds: 2 * HOURS,
      });

      const suggestions = await resolveHomeSuggestions(userId, DAY_1);

      expect(suggestions.map(({ kind }) => kind)).toEqual(["TASTE", "SHORT"]);
      expect(suggestions[1].game.timeToCreditsSeconds).toBe(2 * HOURS);
      expect(suggestions[1].reason).toEqual({ kind: "SHORT" });
    });
  });
});

describe("three short games with a taste suggestion each day", () => {
  it("shows each short game once in turn, oldest added first, before repeating", async () => {
    const { userId } = await seedPersonWithTasteAnchor();
    for (const [position, title] of [
      "Short 1",
      "Short 2",
      "Short 3",
    ].entries()) {
      await seedLibraryGame(db.prisma, {
        userId,
        title,
        timeToCreditsSeconds: HOURS,
        libraryItem: addedInOrder(position),
      });
    }

    expect(await shortTitlesOn(userId, DAY_1)).toEqual(["Short 1"]);
    expect(await shortTitlesOn(userId, DAY_2)).toEqual(["Short 2"]);
    expect(await shortTitlesOn(userId, DAY_3)).toEqual(["Short 3"]);
    expect(await shortTitlesOn(userId, DAY_4)).toEqual(["Short 1"]);
  });

  it("keeps the same short game through the day", async () => {
    const { userId } = await seedPersonWithTasteAnchor();
    for (const [position, title] of ["Short 1", "Short 2"].entries()) {
      await seedLibraryGame(db.prisma, {
        userId,
        title,
        timeToCreditsSeconds: HOURS,
        libraryItem: addedInOrder(position),
      });
    }

    expect(await shortTitlesOn(userId, DAY_1)).toEqual(["Short 1"]);
    expect(await shortTitlesOn(userId, DAY_1)).toEqual(["Short 1"]);
  });
});

describe("a short game that is also the taste suggestion", () => {
  async function seedShortTasteGame(extraShortTitle?: string) {
    const { userId, genre } = await seedTasteUser(db.prisma);
    await seedLibraryGame(db.prisma, {
      userId,
      genreIds: [genre.id],
      title: "Short taste game",
      timeToCreditsSeconds: HOURS,
    });
    if (extraShortTitle) {
      await seedLibraryGame(db.prisma, {
        userId,
        title: extraShortTitle,
        timeToCreditsSeconds: HOURS,
        libraryItem: addedInOrder(5),
      });
    }
    return userId;
  }

  it("is not suggested twice when it is the only short game", async () => {
    const userId = await seedShortTasteGame();

    const suggestions = await resolveHomeSuggestions(userId, DAY_1);

    expect(suggestions.map(({ kind, game }) => [kind, game.title])).toEqual([
      ["TASTE", "Short taste game"],
    ]);
  });

  it("leaves the next short game for the short suggestion", async () => {
    const userId = await seedShortTasteGame("Another short game");

    const suggestions = await resolveHomeSuggestions(userId, DAY_1);

    expect(suggestions.map(({ kind, game }) => [kind, game.title])).toEqual([
      ["TASTE", "Short taste game"],
      ["SHORT", "Another short game"],
    ]);
  });
});
