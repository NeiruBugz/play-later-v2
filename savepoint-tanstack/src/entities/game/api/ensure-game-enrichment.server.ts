import jpeg from "jpeg-js";

import { createLogger } from "@/shared/lib";
import { extractCoverTint } from "@/shared/lib/cover-tint";
import { prisma } from "@/shared/lib/db.server";
import { buildCoverImageUrl } from "@/shared/lib/igdb-image";

import type { Game } from "../../../../shared/lib/prisma/client.ts";
import { getGameCategories } from "./get-game-categories.server";
import { getTimesToBeatForGames } from "./get-times-to-beat.server";
import { writeGameCategories } from "./write-game-categories.server";

const logger = createLogger({ service: "ensure-game-enrichment" });

const TIMES_REFRESH_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
const IGDB_BATCH_SIZE = 10;
const COVER_TINT_CONCURRENCY = 4;
const ENRICHMENT_CAP_MS = 1_500;

export type EnrichableGame = Pick<
  Game,
  | "id"
  | "igdbId"
  | "timeToCreditsSeconds"
  | "timeToCompleteSeconds"
  | "timesToBeatFetchedAt"
  | "coverImage"
  | "coverHue"
  | "coverChroma"
  | "coverTintComputedAt"
  | "categoriesFetchedAt"
>;

export type GameEnrichment = Pick<
  Game,
  | "timeToCreditsSeconds"
  | "timeToCompleteSeconds"
  | "timesToBeatFetchedAt"
  | "coverHue"
  | "coverChroma"
  | "coverTintComputedAt"
  | "categoriesFetchedAt"
>;

type TimesFields = Pick<
  GameEnrichment,
  "timeToCreditsSeconds" | "timeToCompleteSeconds" | "timesToBeatFetchedAt"
>;
type TintFields = Pick<
  GameEnrichment,
  "coverHue" | "coverChroma" | "coverTintComputedAt"
>;

function needsTimes(game: EnrichableGame, now: number): boolean {
  return (
    game.timesToBeatFetchedAt === null ||
    now - game.timesToBeatFetchedAt.getTime() > TIMES_REFRESH_AFTER_MS
  );
}

function needsTint(game: EnrichableGame): boolean {
  return game.coverImage !== null && game.coverTintComputedAt === null;
}

function needsCategories(game: EnrichableGame): boolean {
  return game.categoriesFetchedAt === null;
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    chunks.push(items.slice(start, start + size));
  }
  return chunks;
}

async function fetchTimes(
  batch: EnrichableGame[]
): Promise<Map<string, TimesFields>> {
  const timesByGameId = new Map<string, TimesFields>();
  let timesByIgdbId: Awaited<ReturnType<typeof getTimesToBeatForGames>>;
  try {
    timesByIgdbId = await getTimesToBeatForGames(
      batch.map((game) => game.igdbId)
    );
  } catch (error) {
    logger.warn(
      { error, gameIds: batch.map((game) => game.id) },
      "Times-to-beat enrichment failed; will retry on a later view"
    );
    return timesByGameId;
  }

  for (const game of batch) {
    const times = timesByIgdbId.get(game.igdbId);
    timesByGameId.set(game.id, {
      timeToCreditsSeconds: times?.timeToCreditsSeconds ?? null,
      timeToCompleteSeconds: times?.timeToCompleteSeconds ?? null,
      timesToBeatFetchedAt: new Date(),
    });
  }
  return timesByGameId;
}

async function fetchTint(game: EnrichableGame): Promise<TintFields | null> {
  try {
    const response = await fetch(
      buildCoverImageUrl(game.coverImage, "t_thumb")!
    );
    if (!response.ok) {
      throw new Error(`Cover request failed with status ${response.status}`);
    }
    const { data } = jpeg.decode(new Uint8Array(await response.arrayBuffer()), {
      useTArray: true,
    });
    const tint = extractCoverTint(data);
    return {
      coverHue: tint?.hue ?? null,
      coverChroma: tint?.chroma ?? null,
      coverTintComputedAt: new Date(),
    };
  } catch (error) {
    logger.warn(
      { error, gameId: game.id },
      "Cover tint enrichment failed; will retry on a later view"
    );
    return null;
  }
}

async function fetchTints(
  games: EnrichableGame[]
): Promise<Map<string, TintFields>> {
  const tintsByGameId = new Map<string, TintFields>();
  for (const group of chunk(games, COVER_TINT_CONCURRENCY)) {
    const tints = await Promise.all(group.map(fetchTint));
    group.forEach((game, index) => {
      const tint = tints[index];
      if (tint) tintsByGameId.set(game.id, tint);
    });
  }
  return tintsByGameId;
}

async function fetchAllTimes(
  games: EnrichableGame[]
): Promise<Map<string, TimesFields>> {
  const now = Date.now();
  const timesByGameId = new Map<string, TimesFields>();
  for (const batch of chunk(
    games.filter((game) => needsTimes(game, now)),
    IGDB_BATCH_SIZE
  )) {
    for (const [gameId, times] of await fetchTimes(batch)) {
      timesByGameId.set(gameId, times);
    }
  }
  return timesByGameId;
}

async function storeCategories(
  batch: EnrichableGame[]
): Promise<Map<string, Date>> {
  try {
    const categoriesByIgdbId = await getGameCategories(
      batch.map((game) => game.igdbId)
    );
    const categoriesFetchedAt = await writeGameCategories(
      batch.map((game) => ({
        gameId: game.id,
        genres: categoriesByIgdbId.get(game.igdbId)?.genres ?? [],
        themes: categoriesByIgdbId.get(game.igdbId)?.themes ?? [],
      }))
    );
    return new Map(batch.map((game) => [game.id, categoriesFetchedAt]));
  } catch (error) {
    logger.warn(
      { error, gameIds: batch.map((game) => game.id) },
      "Category enrichment failed; will retry on a later view"
    );
    return new Map();
  }
}

async function storeAllCategories(
  games: EnrichableGame[]
): Promise<Map<string, Date>> {
  const categoriesFetchedAtByGameId = new Map<string, Date>();
  for (const batch of chunk(games.filter(needsCategories), IGDB_BATCH_SIZE)) {
    for (const [gameId, fetchedAt] of await storeCategories(batch)) {
      categoriesFetchedAtByGameId.set(gameId, fetchedAt);
    }
  }
  return categoriesFetchedAtByGameId;
}

export async function ensureGamesEnrichment(
  games: EnrichableGame[]
): Promise<Map<string, GameEnrichment>> {
  const enrichments = new Map<string, GameEnrichment>();

  const [timesByGameId, tintsByGameId, categoriesFetchedAtByGameId] =
    await Promise.all([
      fetchAllTimes(games),
      fetchTints(games.filter(needsTint)),
      storeAllCategories(games),
    ]);

  for (const game of games) {
    const times = timesByGameId.get(game.id);
    const tint = tintsByGameId.get(game.id);
    const categoriesFetchedAt = categoriesFetchedAtByGameId.get(game.id);
    if (!times && !tint && !categoriesFetchedAt) continue;
    const fields = {
      ...game,
      ...times,
      ...tint,
      ...(categoriesFetchedAt && { categoriesFetchedAt }),
    };
    if (times || tint) {
      try {
        await prisma.game.update({
          where: { id: game.id },
          data: { ...times, ...tint },
        });
      } catch (error) {
        logger.warn({ error, gameId: game.id }, "Enrichment write failed");
        continue;
      }
    }
    enrichments.set(game.id, {
      timeToCreditsSeconds: fields.timeToCreditsSeconds,
      timeToCompleteSeconds: fields.timeToCompleteSeconds,
      timesToBeatFetchedAt: fields.timesToBeatFetchedAt,
      coverHue: fields.coverHue,
      coverChroma: fields.coverChroma,
      coverTintComputedAt: fields.coverTintComputedAt,
      categoriesFetchedAt: fields.categoriesFetchedAt,
    });
  }
  return enrichments;
}

/**
 * Enrich one game a person is waiting on. Resolves with whatever the game has
 * once enrichment finishes or `ENRICHMENT_CAP_MS` passes, whichever is first;
 * a slow or failed enrichment is retried the next time the game is shown.
 */
export async function ensureGameEnrichment(
  game: EnrichableGame
): Promise<GameEnrichment> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const capReached = new Promise<GameEnrichment>((resolve) => {
    timer = setTimeout(() => resolve(game), ENRICHMENT_CAP_MS);
  });
  try {
    return await Promise.race([
      ensureGamesEnrichment([game]).then(
        (enrichments) => enrichments.get(game.id) ?? game
      ),
      capReached,
    ]);
  } finally {
    clearTimeout(timer);
  }
}
