/**
 * IGDB Steam-app-id matcher.
 *
 * Resolves a Steam App ID to an IGDB game via IGDB's `external_games`
 * cross-reference (Steam URL → IGDB game). Mirrors canonical
 * `savepoint-app/data-access-layer/services/igdb/igdb-matcher.ts` but
 * tightened to the throw-on-error `AppError` taxonomy.
 *
 * Returns `null` (not throws) when IGDB has no record for the Steam app —
 * "no match" is a legitimate outcome the caller branches on, not an error.
 */
import { queryIgdb } from "./query-igdb";
import { SearchResponseItemSchema, type SearchResponseItem } from "./schemas";

const STEAM_STORE_URL_BASE = "https://store.steampowered.com/app";

export async function matchSteamGameByAppId(
  steamAppId: string
): Promise<SearchResponseItem | null> {
  if (!/^\d+$/.test(steamAppId)) {
    // Caller violation, not an upstream issue — bubble as a programmer error.
    throw new Error(
      `matchSteamGameByAppId: invalid steamAppId "${steamAppId}"`
    );
  }

  const steamUrl = `${STEAM_STORE_URL_BASE}/${steamAppId}`;
  const query = `
    fields id, name, slug, cover.image_id, first_release_date,
           platforms.name, platforms.abbreviation;
    where external_games.url = "${steamUrl}";
    limit 1;
  `;

  const rows = await queryIgdb({
    operation: "Steam-match",
    endpoint: "/games",
    query,
    rowSchema: SearchResponseItemSchema,
    context: { steamAppId },
  });
  return rows[0] ?? null;
}
