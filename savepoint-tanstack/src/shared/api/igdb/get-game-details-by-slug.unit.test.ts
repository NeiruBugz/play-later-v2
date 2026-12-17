import { beforeEach, describe, expect, it, vi } from "vitest";

import { igdbFetch } from "./fetch";
import { getGameDetailsFromIgdb } from "./get-game-details-by-slug";

vi.mock("./fetch", () => ({
  igdbFetch: vi.fn(),
}));

vi.mock("@/shared/lib", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/lib")>();
  const stub = {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
    trace: vi.fn(),
    fatal: vi.fn(),
    child: vi.fn(),
  };
  stub.child = vi.fn(() => stub);
  return { ...actual, createLogger: vi.fn(() => stub) };
});

const igdbFetchMock = igdbFetch as ReturnType<typeof vi.fn>;

function requestedFields(query: string): string[] {
  const fieldList = /fields([^;]+);/.exec(query)?.[1] ?? "";
  return fieldList.split(",").map((field) => field.trim());
}

describe(getGameDetailsFromIgdb, () => {
  beforeEach(() => {
    igdbFetchMock.mockReset();
    igdbFetchMock.mockResolvedValue([]);
  });

  describe("given a lookup by slug", () => {
    beforeEach(async () => {
      await getGameDetailsFromIgdb("half-life-2");
    });

    it("asks IGDB for the release date and how precisely it is known", () => {
      const [, query] = igdbFetchMock.mock.calls[0] ?? [];

      expect(requestedFields(query)).toEqual(
        expect.arrayContaining([
          "release_dates.date",
          "release_dates.date_format",
          "release_dates.y",
          "release_dates.m",
        ])
      );
    });
  });

  describe("given a lookup by slug, for the game page's categories", () => {
    beforeEach(async () => {
      await getGameDetailsFromIgdb("half-life-2");
    });

    it("asks IGDB for the slug of every genre and theme", () => {
      const [, query] = igdbFetchMock.mock.calls[0] ?? [];

      expect(requestedFields(query)).toEqual(
        expect.arrayContaining(["genres.slug", "themes.slug"])
      );
    });
  });
});
