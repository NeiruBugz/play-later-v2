import {
  getGameByIgdbId,
  mapIgdbReleaseDate,
  matchSteamGamesByAppIds,
  type IgdbCategory,
  type SearchResponseItem,
} from "@/shared/api/igdb";
import { createLogger } from "@/shared/lib";
import { prisma } from "@/shared/lib/db.server";
import { ConflictError, NotFoundError } from "@/shared/lib/errors";
import { buildCoverImageUrl } from "@/shared/lib/igdb-image";

import type { Game } from "../../../../shared/lib/prisma/client.ts";
import { ensureGameEnrichment } from "./ensure-game-enrichment.server";
import { setGameSteamAppIds } from "./set-game-steam-app-ids.server";
import { writeGameCategories } from "./write-game-categories.server";

const logger = createLogger({ service: "bring-games-in" });

/**
 * `genres` and `themes` are optional: undefined means the payload did not ask
 * IGDB for them, an empty array means IGDB answered "none".
 */
export type GamePayload = Pick<
  SearchResponseItem,
  "id" | "name" | "slug" | "first_release_date" | "release_dates" | "cover"
> & {
  genres?: IgdbCategory[];
  themes?: IgdbCategory[];
};

const MILLISECONDS_PER_DAY = 86_400_000;

function floorToUtcMidnight(unixSeconds: number): Date {
  const milliseconds = unixSeconds * 1000;
  return new Date(
    Math.floor(milliseconds / MILLISECONDS_PER_DAY) * MILLISECONDS_PER_DAY
  );
}

function buildReleaseColumns(payload: GamePayload) {
  const mapped =
    payload.release_dates === undefined
      ? "unknown"
      : mapIgdbReleaseDate(payload);
  if (mapped !== "unknown") {
    return {
      releaseDate: mapped.releaseDate,
      releaseDatePrecision: mapped.precision,
      releaseDateCheckedAt: new Date(),
    };
  }
  return {
    releaseDate:
      typeof payload.first_release_date === "number"
        ? floorToUtcMidnight(payload.first_release_date)
        : null,
    releaseDatePrecision: null,
    releaseDateCheckedAt: null,
  };
}

async function storeCategoriesFromPayloads(
  payloads: GamePayload[],
  gamesByIgdbId: Map<number, Game>
): Promise<void> {
  const candidates = payloads.flatMap((payload) => {
    const game = gamesByIgdbId.get(payload.id);
    const carriesCategories =
      payload.genres !== undefined || payload.themes !== undefined;
    return game && game.categoriesFetchedAt === null && carriesCategories
      ? [{ game, payload }]
      : [];
  });
  if (candidates.length === 0) return;

  try {
    const categoriesFetchedAt = await writeGameCategories(
      candidates.map(({ game, payload }) => ({
        gameId: game.id,
        genres: payload.genres ?? [],
        themes: payload.themes ?? [],
      }))
    );
    for (const { game } of candidates) {
      gamesByIgdbId.set(game.igdbId, { ...game, categoriesFetchedAt });
    }
  } catch (error) {
    logger.warn(
      { error, gameIds: candidates.map(({ game }) => game.id) },
      "Category write from payload failed; will retry on a later view"
    );
  }
}

async function createMissingGames(
  missing: GamePayload[],
  gamesByIgdbId: Map<number, Game>
): Promise<void> {
  await prisma.game.createMany({
    data: missing.map((payload) => ({
      igdbId: payload.id,
      title: payload.name,
      slug: payload.slug,
      coverImage: buildCoverImageUrl(payload.cover?.image_id, "t_cover_big"),
      ...buildReleaseColumns(payload),
    })),
    skipDuplicates: true,
  });
  const created = await prisma.game.findMany({
    where: { igdbId: { in: missing.map((p) => p.id) } },
  });
  for (const game of created) gamesByIgdbId.set(game.igdbId, game);

  const skipped = missing.filter((p) => !gamesByIgdbId.has(p.id));
  if (skipped.length > 0) {
    logger.warn(
      { skipped: skipped.map((p) => ({ igdbId: p.id, slug: p.slug })) },
      "Games skipped: slug belongs to another catalogue game"
    );
  }
}

/**
 * Put IGDB games in the catalogue: create the ones missing, leave existing rows
 * untouched, return every game by `igdbId`. Payloads that carry `genres` or
 * `themes` also store them for games whose categories were never fetched.
 * Enrichment (times to beat, cover tint) is deferred: it runs the first time a
 * person opens the game or adds it through `bringGameIn`, and
 * `pnpm backfill:enrichment` fills any gap. Use this for many games at once; a
 * sync must not spend an IGDB call and an image download per game.
 *
 * A new game whose `slug` already belongs to a different game is skipped by the
 * insert and is therefore absent from the result.
 */
export async function bringGamesIn(
  payloads: GamePayload[]
): Promise<Map<number, Game>> {
  const unique = [...new Map(payloads.map((p) => [p.id, p])).values()];
  const gamesByIgdbId = new Map<number, Game>();
  if (unique.length === 0) return gamesByIgdbId;

  const existing = await prisma.game.findMany({
    where: { igdbId: { in: unique.map((p) => p.id) } },
  });
  for (const game of existing) gamesByIgdbId.set(game.igdbId, game);

  const missing = unique.filter((p) => !gamesByIgdbId.has(p.id));
  if (missing.length > 0) await createMissingGames(missing, gamesByIgdbId);

  await storeCategoriesFromPayloads(unique, gamesByIgdbId);
  return gamesByIgdbId;
}

/**
 * Put one IGDB game in the catalogue and enrich it before returning, for a
 * person who is waiting on that game (opening it, adding it, importing it).
 * Takes an IGDB id (looked up in IGDB when the catalogue does not have it, a
 * `NotFoundError` when IGDB does not either) or a payload already fetched.
 * Enrichment waits at most `ENRICHMENT_CAP_MS` and never fails the call.
 */
export async function bringGameIn(source: number | GamePayload): Promise<Game> {
  const game = await putGameInCatalogue(source);
  const enrichment = await ensureGameEnrichment(game);
  return { ...game, ...enrichment };
}

async function putGameInCatalogue(source: number | GamePayload): Promise<Game> {
  if (typeof source === "number") {
    const existing = await prisma.game.findUnique({
      where: { igdbId: source },
    });
    if (existing) return existing;
    const remote = await getGameByIgdbId(source);
    if (!remote) {
      throw new NotFoundError("Game not found in IGDB", { igdbId: source });
    }
    return putGameInCatalogue(remote);
  }

  const game = (await bringGamesIn([source])).get(source.id);
  if (!game) {
    throw new ConflictError("Another game already uses this slug", {
      igdbId: source.id,
      slug: source.slug,
    });
  }
  return game;
}

/**
 * The one rule that maps Steam apps to IGDB games (`matchSteamGamesByAppIds`:
 * the main game, then the lowest IGDB id) followed by `bringGamesIn` and
 * recording the Steam app id on each game. One IGDB request however many apps.
 * Apps IGDB cannot place are absent from the result.
 */
export async function bringSteamGamesIn(
  steamAppIds: string[]
): Promise<Map<string, Game>> {
  const matches = await matchSteamGamesByAppIds(steamAppIds);
  const gamesByIgdbId = await bringGamesIn([...matches.values()]);

  const gamesBySteamAppId = new Map<string, Game>();
  for (const [steamAppId, igdbGame] of matches) {
    const game = gamesByIgdbId.get(igdbGame.id);
    if (game) gamesBySteamAppId.set(steamAppId, game);
  }
  await setGameSteamAppIds(
    [...gamesBySteamAppId].map(([steamAppId, game]) => ({
      gameId: game.id,
      steamAppId: Number(steamAppId),
    }))
  );
  return gamesBySteamAppId;
}

/** `bringSteamGamesIn` for one app a person is waiting on: enriched like `bringGameIn`. */
export async function bringSteamGameIn(
  steamAppId: string
): Promise<Game | null> {
  const game = (await bringSteamGamesIn([steamAppId])).get(steamAppId);
  if (!game) return null;
  return { ...game, ...(await ensureGameEnrichment(game)) };
}
