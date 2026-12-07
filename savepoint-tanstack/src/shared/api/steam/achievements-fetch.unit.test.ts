import { afterEach, describe, expect, it, vi } from "vitest";

import {
  fetchPlayerAchievements,
  playerAchievementsResponseSchema,
} from "./achievements-fetch";
import {
  SteamApiUnavailableError,
  SteamProfilePrivateError,
  SteamRateLimitError,
} from "./errors";

vi.mock("@env", () => ({ env: { STEAM_API_KEY: "key" } }));

const stubFetch = (status: number, body: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(body), { status }))
  );

afterEach(() => vi.unstubAllGlobals());

describe("playerAchievementsResponseSchema", () => {
  it("accepts a successful payload", () => {
    const parsed = playerAchievementsResponseSchema.safeParse({
      playerstats: {
        success: true,
        achievements: [{ apiname: "A", achieved: 1, unlocktime: 10 }],
      },
    });
    expect(parsed.success).toBe(true);
  });

  it("accepts a no-stats payload without achievements", () => {
    const parsed = playerAchievementsResponseSchema.safeParse({
      playerstats: { success: false, error: "Requested app has no stats" },
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects a payload without playerstats", () => {
    expect(playerAchievementsResponseSchema.safeParse({}).success).toBe(false);
  });
});

describe("fetchPlayerAchievements", () => {
  it("returns only achieved items with a positive unlock time", async () => {
    stubFetch(200, {
      playerstats: {
        success: true,
        achievements: [
          { apiname: "DONE", achieved: 1, unlocktime: 1_780_000_000 },
          { apiname: "LOCKED", achieved: 0, unlocktime: 0 },
          { apiname: "NO_TIME", achieved: 1, unlocktime: 0 },
        ],
      },
    });

    const result = await fetchPlayerAchievements("steam-id", "730");

    expect(result).toEqual({
      kind: "ok",
      unlocks: [
        { apiName: "DONE", unlockedAt: new Date(1_780_000_000 * 1000) },
      ],
    });
  });

  it("reports no stats for a 400 response", async () => {
    stubFetch(400, {
      playerstats: { success: false, error: "Requested app has no stats" },
    });
    expect(await fetchPlayerAchievements("steam-id", "730")).toEqual({
      kind: "no-stats",
    });
  });

  it("reports no stats for success:false on a 200", async () => {
    stubFetch(200, { playerstats: { success: false, error: "no stats" } });
    expect(await fetchPlayerAchievements("steam-id", "730")).toEqual({
      kind: "no-stats",
    });
  });

  it("throws SteamProfilePrivateError on 403", async () => {
    stubFetch(403, { playerstats: { error: "Profile is not public" } });
    await expect(fetchPlayerAchievements("steam-id", "730")).rejects.toThrow(
      SteamProfilePrivateError
    );
  });

  it("throws SteamRateLimitError on 429", async () => {
    stubFetch(429, {});
    await expect(fetchPlayerAchievements("steam-id", "730")).rejects.toThrow(
      SteamRateLimitError
    );
  });

  it("throws SteamApiUnavailableError on 503", async () => {
    stubFetch(503, {});
    await expect(fetchPlayerAchievements("steam-id", "730")).rejects.toThrow(
      SteamApiUnavailableError
    );
  });
});
