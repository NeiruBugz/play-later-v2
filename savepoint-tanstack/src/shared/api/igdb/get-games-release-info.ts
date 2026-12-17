import { z } from "zod";

import { queryIgdb } from "./query-igdb";

const CHUNK_SIZE = 100;
const PAUSE_BETWEEN_CHUNKS_MS = 300;

const RELEASE_INFO_FIELDS = [
  "first_release_date",
  "release_dates.date",
  "release_dates.date_format",
  "release_dates.y",
  "release_dates.m",
] as const;

const GameReleaseInfoSchema = z.object({
  id: z.number(),
  first_release_date: z.number().nullable().optional(),
  release_dates: z
    .array(
      z.object({
        date: z.number().optional(),
        date_format: z.number().optional(),
        y: z.number().optional(),
        m: z.number().optional(),
      })
    )
    .optional(),
});

export type GameReleaseInfo = z.infer<typeof GameReleaseInfoSchema>;

const pause = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

function chunk<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    chunks.push(items.slice(start, start + size));
  }
  return chunks;
}

async function fetchChunk(igdbIds: number[]): Promise<GameReleaseInfo[]> {
  const query = `fields ${RELEASE_INFO_FIELDS.join(",")}; where id = (${igdbIds.join(",")}); limit ${CHUNK_SIZE};`;

  return queryIgdb({
    operation: "get-games-release-info",
    endpoint: "/games",
    query,
    rowSchema: GameReleaseInfoSchema,
    context: { idCount: igdbIds.length },
  });
}

export async function getGamesReleaseInfoByIgdbIds(
  igdbIds: readonly number[]
): Promise<Map<number, GameReleaseInfo>> {
  const releaseInfoByIgdbId = new Map<number, GameReleaseInfo>();

  for (const [index, igdbIdChunk] of chunk(igdbIds, CHUNK_SIZE).entries()) {
    if (index > 0) await pause(PAUSE_BETWEEN_CHUNKS_MS);
    for (const releaseInfo of await fetchChunk(igdbIdChunk)) {
      releaseInfoByIgdbId.set(releaseInfo.id, releaseInfo);
    }
  }

  return releaseInfoByIgdbId;
}
