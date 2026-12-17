/**
 * IGDB platform-search worker.
 *
 * Searches IGDB's `/platforms` catalog by name and returns the canonical
 * platform names (relevance-ordered, deduped).
 *
 * Behavior:
 *   - Empty trimmed query → returns `[]` WITHOUT calling IGDB.
 *   - Schema validation failure, transport failure or non-2xx → `UpstreamError`
 *     (see `queryIgdb`).
 *   - Order is preserved as IGDB returns it (match relevance) — never sorted
 *     alphabetically.
 */
import { z } from "zod";

import { queryIgdb } from "./query-igdb";

const PlatformNameItemSchema = z.object({ name: z.string() });

const PLATFORM_SEARCH_LIMIT = 8;

export async function searchIgdbPlatforms(query: string): Promise<string[]> {
  const trimmed = query.trim();
  if (trimmed === "") return [];

  const escaped = trimmed.replace(/"/g, "");
  const igdbQuery = `search "${escaped}"; fields name; limit ${PLATFORM_SEARCH_LIMIT};`;

  const rows = await queryIgdb({
    operation: "platform search",
    endpoint: "/platforms",
    query: igdbQuery,
    rowSchema: PlatformNameItemSchema.partial(),
    context: { searchQuery: trimmed },
  });

  const seen = new Set<string>();
  const names: string[] = [];
  for (const item of rows) {
    if (typeof item.name !== "string") continue;
    if (seen.has(item.name)) continue;
    seen.add(item.name);
    names.push(item.name);
  }
  return names;
}
