import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { UpstreamError } from "@/shared/lib/errors";

import { createFakeIgdb } from "../../../../test/support/fake-igdb";
import { IgdbHttpError } from "./errors";
import { igdbFetch } from "./fetch";
import { getGameByIgdbId } from "./get-game-by-id";
import { getGameDetailsFromIgdb } from "./get-game-details-by-slug";
import { getGamesReleaseInfoByIgdbIds } from "./get-games-release-info";
import { matchSteamGameByAppId } from "./match-steam-game";
import { matchSteamGamesByAppIds } from "./match-steam-games";
import { queryIgdb } from "./query-igdb";
import { searchGames } from "./search";
import { searchIgdbPlatforms } from "./search-platforms";

vi.mock("./fetch", () => ({ igdbFetch: vi.fn() }));

const igdb = createFakeIgdb();

const hades = { id: 113112, name: "Hades", slug: "hades" };
const hadesTwo = { id: 270000, name: "Hades II", slug: "hades-ii" };

const NameRowSchema = z.object({ name: z.string() });

function queryPlatformNames() {
  return queryIgdb({
    operation: "platform names",
    endpoint: "/platforms",
    query: 'search "x"; fields name;',
    rowSchema: NameRowSchema,
    context: { searchQuery: "x" },
  });
}

beforeEach(() => {
  igdb.reset();
  vi.mocked(igdbFetch).mockImplementation(igdb.fetch);
});

describe(queryIgdb, () => {
  describe("given IGDB answers with rows matching the schema", () => {
    beforeEach(() => {
      igdb.seedPlatforms("Xbox 360", "PC");
    });

    it("returns the validated rows", async () => {
      expect(await queryPlatformNames()).toEqual([{ name: "Xbox 360" }]);
    });
  });

  describe("given the IGDB request fails", () => {
    let error: unknown;

    beforeEach(async () => {
      igdb.failWith(
        new IgdbHttpError("IGDB 400 Syntax Error", {
          status: 400,
          statusText: "Bad Request",
          resource: "/platforms",
          query: 'search "x"; fields name;',
          requestId: "req-1",
          igdbTitle: "Syntax Error",
        })
      );
      error = await queryPlatformNames().catch((thrown: unknown) => thrown);
    });

    it("throws an UpstreamError naming the operation", () => {
      expect(error).toBeInstanceOf(UpstreamError);
      expect((error as UpstreamError).message).toBe(
        "IGDB platform names failed"
      );
    });

    it("carries the caller's context, the query and IGDB's error details", () => {
      expect((error as UpstreamError).context).toMatchObject({
        searchQuery: "x",
        query: 'search "x"; fields name;',
        igdbTitle: "Syntax Error",
        status: 400,
      });
    });
  });

  describe("given IGDB answers with rows that do not match the schema", () => {
    let error: unknown;

    beforeEach(async () => {
      vi.mocked(igdbFetch).mockResolvedValue([{ name: 42 }]);
      error = await queryPlatformNames().catch((thrown: unknown) => thrown);
    });

    it("throws an UpstreamError saying the response was malformed", () => {
      expect(error).toBeInstanceOf(UpstreamError);
      expect((error as UpstreamError).message).toBe(
        "IGDB platform names returned malformed response"
      );
    });

    it("carries the caller's context", () => {
      expect((error as UpstreamError).context).toEqual({ searchQuery: "x" });
    });
  });
});

describe("the fake IGDB answering the app's endpoint functions", () => {
  beforeEach(() => {
    igdb.seedGame({ ...hades, cover: { image_id: "co1" } });
    igdb.seedGame(hadesTwo);
    igdb.seedSteamGame("1145360", hades);
    igdb.seedSteamAppWithoutGame("999");
    igdb.seedPlatforms("PC (Microsoft Windows)", "PlayStation 5");
  });

  it("finds a game by IGDB id", async () => {
    expect(await getGameByIgdbId(hades.id)).toMatchObject({ slug: "hades" });
  });

  it("answers null for an unknown IGDB id", async () => {
    expect(await getGameByIgdbId(1)).toBeNull();
  });

  it("finds game details by slug", async () => {
    expect(await getGameDetailsFromIgdb("hades-ii")).toMatchObject({
      id: hadesTwo.id,
    });
  });

  it("searches games by name", async () => {
    const { games } = await searchGames({ name: "hades" });

    expect(games.map((game) => game.id)).toEqual([hades.id, hadesTwo.id]);
  });

  it("returns release info for many ids", async () => {
    const releaseInfo = await getGamesReleaseInfoByIgdbIds([hades.id, 1]);

    expect([...releaseInfo.keys()]).toEqual([hades.id]);
  });

  it("matches one Steam app id through the game's external_games url", async () => {
    expect(await matchSteamGameByAppId("1145360")).toMatchObject({
      id: hades.id,
    });
    expect(await matchSteamGameByAppId("999")).toBeNull();
  });

  it("matches many Steam app ids through /external_games, skipping ids with no game", async () => {
    const matches = await matchSteamGamesByAppIds(["1145360", "999", "5"]);

    expect([...matches.keys()]).toEqual(["1145360"]);
    expect(igdb.steamAppIdsRequested()).toEqual([["1145360", "999", "5"]]);
  });

  it("searches platforms by name", async () => {
    expect(await searchIgdbPlatforms("play")).toEqual(["PlayStation 5"]);
  });
});
