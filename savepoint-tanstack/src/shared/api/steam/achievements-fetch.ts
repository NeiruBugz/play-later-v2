/**
 * Leaf Steam client for `ISteamUserStats/GetPlayerAchievements/v1`.
 *
 * Outcomes:
 *   - 200 success / achievements       -> { kind: "ok", unlocks }
 *   - 400 or success:false (no stats)  -> { kind: "no-stats" }
 *   - 403 or "not public"              -> SteamProfilePrivateError
 *   - 429                              -> SteamRateLimitError
 *   - 5xx / network                    -> SteamApiUnavailableError
 *   - other 4xx / schema drift         -> UpstreamError
 *
 * Imports only the core env, never a web barrel.
 */
import { env } from "@env";
import { z } from "zod";

import { UpstreamError } from "@/shared/lib/errors";

import {
  SteamApiUnavailableError,
  SteamProfilePrivateError,
  SteamRateLimitError,
} from "./errors";

const STEAM_BASE_URL = "https://api.steampowered.com";
const RESOURCE = "/ISteamUserStats/GetPlayerAchievements/v1/";

export const playerAchievementsResponseSchema = z.object({
  playerstats: z.object({
    success: z.boolean().optional(),
    error: z.string().optional(),
    achievements: z
      .array(
        z.object({
          apiname: z.string(),
          achieved: z.number(),
          unlocktime: z.number(),
        })
      )
      .optional(),
  }),
});

export type AchievementUnlock = { apiName: string; unlockedAt: Date };

export type PlayerAchievementsResult =
  | { kind: "ok"; unlocks: AchievementUnlock[] }
  | { kind: "no-stats" };

const isNotPublic = (error: string | undefined) =>
  error !== undefined && /not public/i.test(error);

export async function fetchPlayerAchievements(
  steamId64: string,
  appId: string
): Promise<PlayerAchievementsResult> {
  const url = new URL(`${STEAM_BASE_URL}${RESOURCE}`);
  url.searchParams.set("key", env.STEAM_API_KEY);
  url.searchParams.set("steamid", steamId64);
  url.searchParams.set("appid", appId);

  let res: Response;
  try {
    res = await fetch(url.toString());
  } catch {
    throw new SteamApiUnavailableError(undefined, { resource: RESOURCE });
  }

  if (res.status === 403) {
    throw new SteamProfilePrivateError(undefined, { resource: RESOURCE });
  }
  if (res.status === 429) {
    throw new SteamRateLimitError(undefined, { resource: RESOURCE });
  }
  if (res.status >= 500) {
    throw new SteamApiUnavailableError(undefined, {
      resource: RESOURCE,
      status: res.status,
    });
  }
  if (res.status === 400) {
    return { kind: "no-stats" };
  }
  if (!res.ok) {
    throw new UpstreamError(`Steam ${RESOURCE} failed: HTTP ${res.status}`, {
      resource: RESOURCE,
      status: res.status,
    });
  }

  const parsed = playerAchievementsResponseSchema.safeParse(await res.json());
  if (!parsed.success) {
    throw new UpstreamError("Steam response schema mismatch", {
      resource: RESOURCE,
    });
  }

  const { success, error, achievements } = parsed.data.playerstats;
  if (isNotPublic(error)) {
    throw new SteamProfilePrivateError(undefined, { resource: RESOURCE });
  }
  if (success === false) {
    return { kind: "no-stats" };
  }
  return {
    kind: "ok",
    unlocks: (achievements ?? [])
      .filter((item) => item.achieved === 1 && item.unlocktime > 0)
      .map((item) => ({
        apiName: item.apiname,
        unlockedAt: new Date(item.unlocktime * 1000),
      })),
  };
}
