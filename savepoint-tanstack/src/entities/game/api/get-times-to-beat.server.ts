import { z } from "zod";

import {
  buildTimesToBeatBatchQuery,
  buildTimesToBeatQuery,
} from "@/shared/api/igdb/queries";
import { queryIgdb } from "@/shared/api/igdb/query-igdb";
import { TimesToBeatItemSchema } from "@/shared/api/igdb/schemas";

export interface TimesToBeat {
  timeToCreditsSeconds: number | null;
  timeToCompleteSeconds: number | null;
}

type TimesToBeatItem = z.infer<typeof TimesToBeatItemSchema>;

const fetchTimesToBeatItems = (
  query: string,
  context: Record<string, unknown>
): Promise<TimesToBeatItem[]> =>
  queryIgdb({
    operation: "get-times-to-beat",
    endpoint: "/game_time_to_beats",
    query,
    rowSchema: TimesToBeatItemSchema,
    context,
  });

function toTimesToBeat(item: TimesToBeatItem): TimesToBeat | null {
  const timeToCreditsSeconds = item.hastily ?? null;
  const timeToCompleteSeconds = item.completely ?? null;
  if (timeToCreditsSeconds === null && timeToCompleteSeconds === null) {
    return null;
  }
  return { timeToCreditsSeconds, timeToCompleteSeconds };
}

export async function getTimesToBeat(params: {
  igdbId: number;
}): Promise<TimesToBeat | null> {
  const { igdbId } = params;
  const items = await fetchTimesToBeatItems(buildTimesToBeatQuery(igdbId), {
    igdbId,
  });
  const first = items[0];
  return first ? toTimesToBeat(first) : null;
}

export async function getTimesToBeatForGames(
  igdbIds: number[]
): Promise<Map<number, TimesToBeat>> {
  const items = await fetchTimesToBeatItems(
    buildTimesToBeatBatchQuery(igdbIds),
    { igdbIds }
  );
  const timesByIgdbId = new Map<number, TimesToBeat>();
  for (const item of items) {
    if (item.game_id === undefined) continue;
    const times = toTimesToBeat(item);
    if (times) timesByIgdbId.set(item.game_id, times);
  }
  return timesByIgdbId;
}
