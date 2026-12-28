/**
 * IGDB game-search worker.
 *
 * Behavioral simplification vs canonical `IgdbService.searchGamesByName`:
 *   - Empty result → `{ games: [], count: 0 }` (canonical throws `NotFoundError`).
 *   - Schema-validation failure → `UpstreamError` (canonical returns `undefined`
 *     from a swallowed safeParse and then throws `NotFoundError`).
 *   - No name normalization (canonical applies `normalizeGameTitle` /
 *     `normalizeString`). Add only if a search-quality bug surfaces.
 *   - No retry, no rate limiter, no 401 token-refresh dance.
 */
import { buildSearchQuery, type SearchGamesParams } from "@continue/core/igdb";

import { queryIgdb } from "./query-igdb";
import { SearchResponseItemSchema, type SearchResponseItem } from "./schemas";

export type { SearchGamesParams } from "@continue/core/igdb";

export interface SearchGamesResult {
  games: SearchResponseItem[];
  count: number;
}

export async function searchGames(
  params: SearchGamesParams
): Promise<SearchGamesResult> {
  const query = buildSearchQuery(params);
  const games = await queryIgdb({
    operation: "search",
    endpoint: "/games",
    query,
    rowSchema: SearchResponseItemSchema,
    context: { searchQuery: params.name },
  });

  return { games, count: games.length };
}
