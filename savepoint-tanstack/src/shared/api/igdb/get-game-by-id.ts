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
import { buildGameByIdQuery } from "@continue/core/igdb";

import { queryIgdb } from "./query-igdb";
import { SearchResponseItemSchema, type SearchResponseItem } from "./schemas";

export async function getGameByIgdbId(
  igdbId: number
): Promise<SearchResponseItem | null> {
  const query = buildGameByIdQuery(igdbId);

  const rows = await queryIgdb({
    operation: "get-game-by-id",
    endpoint: "/games",
    query,
    rowSchema: SearchResponseItemSchema,
    context: { igdbId },
  });
  return rows[0] ?? null;
}
