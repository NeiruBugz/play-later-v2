import { beforeEach, describe, expect, it, vi } from "vitest";

import { igdbFetch } from "@/shared/api/igdb/fetch";
import { UpstreamError } from "@/shared/lib/errors";

import { installFakeIgdb } from "../../../../test/support/fake-igdb";
import { getGameCategories } from "./get-game-categories.server";

vi.mock("@/shared/api/igdb/fetch", () => ({ igdbFetch: vi.fn() }));

const igdb = installFakeIgdb(vi.mocked(igdbFetch));

const ADVENTURE = { id: 31, name: "Adventure", slug: "adventure" };
const PUZZLE = { id: 9, name: "Puzzle", slug: "puzzle" };
const HORROR = { id: 19, name: "Horror", slug: "horror" };

describe(getGameCategories, () => {
  describe("given IGDB knows genres and themes for the games", () => {
    beforeEach(() => {
      igdb.seedGame({
        id: 1,
        name: "One",
        slug: "one",
        genres: [ADVENTURE, PUZZLE],
        themes: [HORROR],
      });
      igdb.seedGame({ id: 2, name: "Two", slug: "two", genres: [PUZZLE] });
    });

    it("returns each game's genres and themes with their slugs", async () => {
      const categories = await getGameCategories([1, 2]);

      expect(categories.get(1)).toEqual({
        genres: [ADVENTURE, PUZZLE],
        themes: [HORROR],
      });
    });

    it("gives a game IGDB lists no themes for an empty theme list", async () => {
      const categories = await getGameCategories([1, 2]);

      expect(categories.get(2)).toEqual({ genres: [PUZZLE], themes: [] });
    });

    it("asks for all the games in one request, with genre and theme slugs", async () => {
      await getGameCategories([1, 2]);

      expect(igdb.gameIdsRequested()).toEqual([[1, 2]]);
      expect(igdb.requests[0]?.query).toContain("genres.slug");
      expect(igdb.requests[0]?.query).toContain("themes.slug");
    });
  });

  describe("given IGDB has no answer for one of the games", () => {
    it("maps the missing game to empty lists, so it counts as checked with none", async () => {
      igdb.seedGame({ id: 1, name: "One", slug: "one", genres: [ADVENTURE] });

      const categories = await getGameCategories([1, 404]);

      expect(categories.get(404)).toEqual({ genres: [], themes: [] });
      expect([...categories.keys()]).toEqual([1, 404]);
    });
  });

  describe("given IGDB fails", () => {
    it("throws UpstreamError", async () => {
      igdb.failWith(new Error("IGDB 500"));

      await expect(getGameCategories([1])).rejects.toBeInstanceOf(
        UpstreamError
      );
    });
  });

  describe("given IGDB answers with something that is not a list of games", () => {
    it("throws UpstreamError", async () => {
      igdb.answerWithRaw("/games", { message: "unexpected" });

      await expect(getGameCategories([1])).rejects.toBeInstanceOf(
        UpstreamError
      );
    });
  });

  describe("given a genre arrives without a slug", () => {
    it("throws UpstreamError rather than storing a category it cannot name", async () => {
      igdb.seedGame({
        id: 1,
        name: "One",
        slug: "one",
        genres: [{ id: 31, name: "Adventure" }],
      });

      await expect(getGameCategories([1])).rejects.toBeInstanceOf(
        UpstreamError
      );
    });
  });
});
