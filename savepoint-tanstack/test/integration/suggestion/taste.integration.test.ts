import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { resolveHomeSuggestions } from "@/entities/suggestion/api/resolve-home-suggestions.server";

import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";
import {
  seedGenre,
  seedLibraryGame,
  seedLikedGenre,
  seedPerson,
  seedTheme,
} from "./seed.ts";

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("suggestion-taste");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

const TODAY = "2026-12-15";

async function suggestionFor(ratings: number[]) {
  const user = await seedPerson(db.prisma);
  const genre = await seedGenre(db.prisma, "Horror");
  await seedLikedGenre(db.prisma, user.id, genre.id, ratings);
  await seedLibraryGame(db.prisma, {
    userId: user.id,
    genreIds: [genre.id],
    title: "Candidate",
  });
  const [suggestion] = await resolveHomeSuggestions(user.id, TODAY);
  return suggestion;
}

describe("taste thresholds", () => {
  it.each([
    { ratings: [9, 9], liked: false, why: "two ratings are too few" },
    { ratings: [9, 9, 9], liked: true, why: "three ratings are enough" },
    { ratings: [7, 7, 7], liked: false, why: "an average of 7 is too low" },
    { ratings: [8, 8, 8], liked: true, why: "an average of 8 is enough" },
    { ratings: [7, 8, 9], liked: true, why: "an average of exactly 8 counts" },
    {
      ratings: [7, 8, 8],
      liked: false,
      why: "an average just under 8 is too low",
    },
  ])("given ratings $ratings, $why", async ({ ratings, liked }) => {
    const suggestion = await suggestionFor(ratings);

    expect(suggestion !== undefined).toBe(liked);
    if (suggestion) {
      expect(suggestion.reason).toEqual({
        kind: "TASTE",
        categoryName: "Horror",
      });
    }
  });

  describe("given ratings on games that are not in the Want backlog", () => {
    it("counts rated Done, not owned and queued items alike", async () => {
      const user = await seedPerson(db.prisma);
      const genre = await seedGenre(db.prisma, "Strategy");
      const candidate = { userId: user.id, genreIds: [genre.id] };
      await seedLibraryGame(db.prisma, {
        ...candidate,
        libraryItem: { status: "DONE", rating: 9 },
      });
      await seedLibraryGame(db.prisma, {
        ...candidate,
        libraryItem: { status: "WANT", isOwned: false, rating: 9 },
      });
      await seedLibraryGame(db.prisma, {
        ...candidate,
        libraryItem: { status: "WANT", upNextPosition: 1, rating: 9 },
      });
      await seedLibraryGame(db.prisma, { ...candidate, title: "Candidate" });

      const [suggestion] = await resolveHomeSuggestions(user.id, TODAY);

      expect(suggestion.game.title).toBe("Candidate");
    });
  });

  describe("given rated games whose categories were never fetched", () => {
    it("ignores them, even when they carry legacy genre links", async () => {
      const user = await seedPerson(db.prisma);
      const genre = await seedGenre(db.prisma, "Puzzle");
      await seedLikedGenre(db.prisma, user.id, genre.id, [9, 9]);
      await seedLibraryGame(db.prisma, {
        userId: user.id,
        genreIds: [genre.id],
        categoriesFetched: false,
        libraryItem: { status: "DONE", rating: 9 },
      });
      await seedLibraryGame(db.prisma, {
        userId: user.id,
        genreIds: [genre.id],
        title: "Candidate",
      });

      expect(await resolveHomeSuggestions(user.id, TODAY)).toEqual([]);
    });
  });

  describe("given a theme the person rates highly", () => {
    it("suggests a game of that theme and names the theme", async () => {
      const user = await seedPerson(db.prisma);
      const theme = await seedTheme(db.prisma, "Survival");
      for (const rating of [9, 10, 8]) {
        await seedLibraryGame(db.prisma, {
          userId: user.id,
          themeIds: [theme.id],
          libraryItem: { status: "DONE", rating },
        });
      }
      await seedLibraryGame(db.prisma, {
        userId: user.id,
        themeIds: [theme.id],
        title: "Candidate",
      });

      const [suggestion] = await resolveHomeSuggestions(user.id, TODAY);

      expect(suggestion.reason).toEqual({
        kind: "TASTE",
        categoryName: "Survival",
      });
    });
  });
});

describe("best-category tie-break", () => {
  async function reasonForTwoQualifyingCategories(options: {
    horror: number[];
    platform: number[];
  }) {
    const user = await seedPerson(db.prisma);
    const horror = await seedGenre(db.prisma, "Horror");
    const platform = await seedGenre(db.prisma, "Platform");
    await seedLikedGenre(db.prisma, user.id, horror.id, options.horror);
    await seedLikedGenre(db.prisma, user.id, platform.id, options.platform);
    await seedLibraryGame(db.prisma, {
      userId: user.id,
      genreIds: [platform.id, horror.id],
      title: "Candidate",
    });
    const [suggestion] = await resolveHomeSuggestions(user.id, TODAY);
    return suggestion.reason;
  }

  it("prefers the higher average", async () => {
    expect(
      await reasonForTwoQualifyingCategories({
        horror: [8, 8, 8],
        platform: [10, 9, 9],
      })
    ).toEqual({ kind: "TASTE", categoryName: "Platform" });
  });

  it("prefers more ratings when the averages tie", async () => {
    expect(
      await reasonForTwoQualifyingCategories({
        horror: [9, 9, 9],
        platform: [9, 9, 9, 9],
      })
    ).toEqual({ kind: "TASTE", categoryName: "Platform" });
  });

  it("falls back to the name when average and count tie", async () => {
    expect(
      await reasonForTwoQualifyingCategories({
        horror: [9, 9, 9],
        platform: [9, 9, 9],
      })
    ).toEqual({ kind: "TASTE", categoryName: "Horror" });
  });
});
