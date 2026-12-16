/**
 * IGDB game-by-id worker.
 *
 * Fetches a single IGDB game by its numeric `id`.
 *
 * Behavior:
 *   - Empty result array → returns `null` (caller decides whether that is
 *     `NotFoundError` vs an acceptable "not in IGDB").
 *   - Schema validation failure, transport failure or non-2xx → `UpstreamError`
 *     (see `queryIgdb`).
 */
import { queryIgdb } from "./query-igdb";
import { SearchResponseItemSchema, type SearchResponseItem } from "./schemas";

const GAME_FIELDS = [
  "name",
  "slug",
  "first_release_date",
  "release_dates.date",
  "release_dates.date_format",
  "release_dates.y",
  "release_dates.m",
  "cover.image_id",
  "platforms.name",
] as const;

export async function getGameByIgdbId(
  igdbId: number
): Promise<SearchResponseItem | null> {
  const query = `fields ${GAME_FIELDS.join(",")}; where id = ${igdbId}; limit 1;`;

  const rows = await queryIgdb({
    operation: "get-game-by-id",
    endpoint: "/games",
    query,
    rowSchema: SearchResponseItemSchema,
    context: { igdbId },
  });
  return rows[0] ?? null;
}
