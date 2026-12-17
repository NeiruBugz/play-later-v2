/**
 * Integration test for `getTimesToBeat`.
 *
 * IGDB is the in-memory fake. No DB writes — read-through IGDB query against
 * `/game_time_to_beats`. `hastily` is the time to credits, `completely` the
 * time to 100%; `normally` is not read.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { getTimesToBeat } from "@/entities/game/api/get-times-to-beat.server";
import { igdbFetch } from "@/shared/api/igdb/fetch";
import { UpstreamError } from "@/shared/lib/errors";

import {
  setupIsolatedDatabase,
  type IsolatedDatabase,
} from "../setup/isolated-db.ts";
import { installFakeIgdb } from "../support/fake-igdb.ts";

vi.mock("@/shared/api/igdb/fetch", () => ({ igdbFetch: vi.fn() }));

const igdb = installFakeIgdb(vi.mocked(igdbFetch));

let db: IsolatedDatabase;

beforeAll(async () => {
  db = await setupIsolatedDatabase("get-times-to-beat");
}, 60_000);

afterAll(async () => {
  await db?.teardown();
});

const IGDB_ID = 5555;

describe("getTimesToBeat", () => {
  it("returns raw seconds when IGDB has both fields", async () => {
    igdb.seedTimesToBeat(IGDB_ID, { hastily: 36000, completely: 90000 });

    const result = await getTimesToBeat({ igdbId: IGDB_ID });
    expect(result).toEqual({
      timeToCreditsSeconds: 36000,
      timeToCompleteSeconds: 90000,
    });
  });

  it("asks IGDB for hastily and completely", async () => {
    await getTimesToBeat({ igdbId: IGDB_ID });

    expect(igdb.requestsTo("/game_time_to_beats")[0]?.query).toContain(
      "fields hastily, completely;"
    );
  });

  it("ignores `normally` — it is not the time to credits", async () => {
    igdb.seedTimesToBeat(IGDB_ID, { normally: 50000 });

    const result = await getTimesToBeat({ igdbId: IGDB_ID });
    expect(result).toBeNull();
  });

  it("returns null when IGDB returns no items for the game", async () => {
    const result = await getTimesToBeat({ igdbId: IGDB_ID });
    expect(result).toBeNull();
  });

  it("returns null when both `hastily` and `completely` are missing", async () => {
    igdb.seedTimesToBeat(IGDB_ID, {});

    const result = await getTimesToBeat({ igdbId: IGDB_ID });
    expect(result).toBeNull();
  });

  it("returns the time to credits only when `completely` is missing", async () => {
    igdb.seedTimesToBeat(IGDB_ID, { hastily: 18000 });

    const result = await getTimesToBeat({ igdbId: IGDB_ID });
    expect(result).toEqual({
      timeToCreditsSeconds: 18000,
      timeToCompleteSeconds: null,
    });
  });

  it("throws UpstreamError on transport / non-2xx", async () => {
    igdb.failWith(new Error("IGDB 500"));

    await expect(getTimesToBeat({ igdbId: IGDB_ID })).rejects.toThrow(
      UpstreamError
    );
  });

  it("throws UpstreamError on malformed response", async () => {
    igdb.answerWithRaw("/game_time_to_beats", [{ hastily: "not-a-number" }]);

    await expect(getTimesToBeat({ igdbId: IGDB_ID })).rejects.toThrow(
      UpstreamError
    );
  });

  it("does not write to the Game table", async () => {
    igdb.seedTimesToBeat(IGDB_ID, { hastily: 36000 });

    const before = await db.prisma.game.count();
    await getTimesToBeat({ igdbId: IGDB_ID });
    const after = await db.prisma.game.count();

    expect(after).toBe(before);
  });
});
