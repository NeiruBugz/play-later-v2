/**
 * Integration tests for getHomeSuggestionsWorker (foot-gun #8: the worker, not
 * the createServerFn wrapper).
 *
 * Contract: a signed-in user with a device day within one day of the server's
 * UTC day gets `{ suggestions }`; an unsigned caller or a bad device day is
 * rejected before anything is read or written.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { getHomeSuggestionsWorker } from "@/features/home-suggestions/api/get-home-suggestions-fn.worker";
import { toUtcCalendarDay } from "@/shared/lib/date";
import { UnauthorizedError, ValidationError } from "@/shared/lib/errors";

import {
  createGame,
  createLibraryItem,
  createUser,
} from "../../factories/index.ts";
import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../../setup/isolated-db.ts";

const NOW = new Date();
const UTC_TODAY = toUtcCalendarDay(NOW);
const THREE_DAYS_AGO = toUtcCalendarDay(
  new Date(NOW.getTime() - 3 * 86_400_000)
);
const LONG_AGO = new Date("2020-01-01T00:00:00.000Z");

let db: IsolatedDatabase;
let userId: string;

const actions = {
  addCategorizedGame: async (
    title: string,
    categoryId: string,
    library: { rating?: number; status?: "WANT" | "DONE" } = {}
  ) => {
    const game = await createGame(db.prisma, {
      title,
      slug: title.toLowerCase().replaceAll(" ", "-"),
      releaseDate: LONG_AGO,
      releaseDatePrecision: "DAY",
      categoriesFetchedAt: NOW,
    });
    await db.prisma.gameGenre.create({
      data: { gameId: game.id, genreId: categoryId },
    });
    await createLibraryItem(db.prisma, {
      userId,
      gameId: game.id,
      status: library.status ?? "WANT",
      rating: library.rating ?? null,
    });
  },
  askForSuggestions: (today: unknown) =>
    getHomeSuggestionsWorker(userId, { today }),
};

beforeAll(async () => {
  db = await setupIsolatedDatabase("home-suggestions-worker");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

beforeEach(async () => {
  await db.prisma.suggestionDay.deleteMany();
  await db.prisma.libraryItem.deleteMany();
  await db.prisma.game.deleteMany();
  await db.prisma.genre.deleteMany();
  await db.prisma.user.deleteMany();
  userId = (await createUser(db.prisma)).id;
});

describe("getHomeSuggestionsWorker", () => {
  describe("given no signed-in user", () => {
    it("throws an UnauthorizedError", async () => {
      await expect(
        getHomeSuggestionsWorker(undefined, { today: UTC_TODAY })
      ).rejects.toBeInstanceOf(UnauthorizedError);
    });
  });

  describe.each([
    ["a device day three days off", { today: THREE_DAYS_AGO }],
    ["an impossible date", { today: "2026-02-30" }],
    ["a missing day", {}],
    ["a day that is not a string", { today: 20261112 }],
    ["no input", undefined],
  ])("given %s", (_label, input) => {
    it("rejects the call and records no suggestion day", async () => {
      await expect(getHomeSuggestionsWorker(userId, input)).rejects.toThrow();
      expect(await db.prisma.suggestionDay.count()).toBe(0);
    });
  });

  describe("given a device day three days off", () => {
    it("throws a ValidationError", async () => {
      await expect(
        actions.askForSuggestions(THREE_DAYS_AGO)
      ).rejects.toBeInstanceOf(ValidationError);
    });
  });

  describe("given an empty library", () => {
    it("returns an empty list", async () => {
      expect(await actions.askForSuggestions(UTC_TODAY)).toEqual({
        suggestions: [],
      });
    });
  });

  describe("given three highly rated Horror games and an owned Horror game still to play", () => {
    beforeEach(async () => {
      const horror = await db.prisma.genre.create({
        data: { igdbId: 19, name: "Horror", slug: "horror" },
      });
      for (const [index, title] of [
        "Alien Isolation",
        "Resident Evil 2",
        "Amnesia",
      ].entries()) {
        await actions.addCategorizedGame(title, horror.id, {
          status: "DONE",
          rating: 9 + (index % 2),
        });
      }
      await actions.addCategorizedGame("Signalis", horror.id);
    });

    it("suggests the Horror game with the taste reason", async () => {
      const { suggestions } = await actions.askForSuggestions(UTC_TODAY);

      expect(suggestions).toHaveLength(1);
      expect(suggestions[0]).toMatchObject({
        kind: "TASTE",
        game: { slug: "signalis", title: "Signalis" },
        reason: { kind: "TASTE", categoryName: "Horror" },
      });
    });

    it("gives the same answer when asked again the same day", async () => {
      const first = await actions.askForSuggestions(UTC_TODAY);

      expect(await actions.askForSuggestions(UTC_TODAY)).toEqual(first);
    });
  });
});
