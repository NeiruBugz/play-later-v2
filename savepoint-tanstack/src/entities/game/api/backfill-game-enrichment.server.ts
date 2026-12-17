import { prisma } from "@/shared/lib/db.server";

import { ensureGamesEnrichment } from "./ensure-game-enrichment.server";

const REQUEST_SIZE = 10;
/**
 * Each batch of 10 games can send two IGDB requests at once (times to beat and
 * categories), and IGDB allows 4 requests per second, so batches start at least
 * 600 ms apart: at most 2 requests per 600 ms.
 */
const DEFAULT_DELAY_BETWEEN_REQUESTS_MS = 600;

export type EnrichmentCoverage = {
  totalGames: number;
  gamesWithCreditsTime: number;
  /** Games whose genres and themes were asked of IGDB, including games IGDB filed under none. */
  gamesWithCategoriesChecked: number;
  /** Checked games with at least one genre or theme. */
  gamesWithAnyCategory: number;
};

type BackfillOptions = { delayBetweenRequestsMs?: number };

function pause(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function countCoverage(): Promise<EnrichmentCoverage> {
  const [
    totalGames,
    gamesWithCreditsTime,
    gamesWithCategoriesChecked,
    gamesWithAnyCategory,
  ] = await Promise.all([
    prisma.game.count(),
    prisma.game.count({ where: { timeToCreditsSeconds: { not: null } } }),
    prisma.game.count({ where: { categoriesFetchedAt: { not: null } } }),
    prisma.game.count({
      where: {
        categoriesFetchedAt: { not: null },
        OR: [{ genres: { some: {} } }, { themes: { some: {} } }],
      },
    }),
  ]);
  return {
    totalGames,
    gamesWithCreditsTime,
    gamesWithCategoriesChecked,
    gamesWithAnyCategory,
  };
}

export function countGamesWithCoverTint(): Promise<number> {
  return prisma.game.count({ where: { coverHue: { not: null } } });
}

export async function backfillGameEnrichment({
  delayBetweenRequestsMs = DEFAULT_DELAY_BETWEEN_REQUESTS_MS,
}: BackfillOptions = {}): Promise<EnrichmentCoverage> {
  const unenrichedGames = await prisma.game.findMany({
    where: {
      OR: [
        { timesToBeatFetchedAt: null },
        { coverTintComputedAt: null },
        { categoriesFetchedAt: null },
      ],
    },
    select: {
      id: true,
      igdbId: true,
      timeToCreditsSeconds: true,
      timeToCompleteSeconds: true,
      timesToBeatFetchedAt: true,
      coverImage: true,
      coverHue: true,
      coverChroma: true,
      coverTintComputedAt: true,
      categoriesFetchedAt: true,
    },
    orderBy: { id: "asc" },
  });

  for (let start = 0; start < unenrichedGames.length; start += REQUEST_SIZE) {
    if (start > 0) await pause(delayBetweenRequestsMs);
    await ensureGamesEnrichment(
      unenrichedGames.slice(start, start + REQUEST_SIZE)
    );
  }

  return countCoverage();
}
