import { z } from "zod";

import { queryIgdb } from "./query-igdb";
import {
  IgdbCategorySchema,
  SearchResponseItemSchema,
  type IgdbCategory,
  type SearchResponseItem,
} from "./schemas";

const STEAM_EXTERNAL_GAME_SOURCE_ID = 1;
const MAIN_GAME_TYPE = 0;
const MAX_EXTERNAL_GAME_ROWS = 500;

const EXTERNAL_GAME_FIELDS = [
  "uid",
  "game.id",
  "game.name",
  "game.slug",
  "game.first_release_date",
  "game.cover.image_id",
  "game.game_type",
  "game.release_dates.date",
  "game.release_dates.date_format",
  "game.release_dates.y",
  "game.release_dates.m",
  "game.release_dates.human",
  "game.genres.id",
  "game.genres.name",
  "game.genres.slug",
  "game.themes.id",
  "game.themes.name",
  "game.themes.slug",
].join(", ");

const ExternalGameRowSchema = z.object({
  uid: z.string(),
  game: SearchResponseItemSchema.extend({
    genres: z.unknown().optional(),
    themes: z.unknown().optional(),
  }).optional(),
});

const CategoriesSchema = z.array(IgdbCategorySchema);

/**
 * IGDB omits a category field for a game that has none: that is "checked,
 * none" (`[]`). A malformed field makes both read as "not requested" (`undefined`),
 * so the game still matches and its categories are fetched on a later view.
 */
function readCategories(field: unknown): IgdbCategory[] | undefined {
  if (field === undefined) return [];
  const parsed = CategoriesSchema.safeParse(field);
  return parsed.success ? parsed.data : undefined;
}

function readBothCategories(game: { genres?: unknown; themes?: unknown }): {
  genres?: IgdbCategory[];
  themes?: IgdbCategory[];
} {
  const genres = readCategories(game.genres);
  const themes = readCategories(game.themes);
  return genres && themes ? { genres, themes } : {};
}

function gameTypeOf(game: SearchResponseItem): number | undefined {
  return typeof game.game_type === "object"
    ? game.game_type.id
    : game.game_type;
}

function isPreferredOver(
  candidate: SearchResponseItem,
  current: SearchResponseItem
): boolean {
  const candidateIsMain = gameTypeOf(candidate) === MAIN_GAME_TYPE;
  const currentIsMain = gameTypeOf(current) === MAIN_GAME_TYPE;
  if (candidateIsMain !== currentIsMain) return candidateIsMain;
  return candidate.id < current.id;
}

/**
 * Resolve many Steam app ids to IGDB games with ONE `/external_games` request
 * (`external_game_source = 1` is Steam). Unfound ids, and ids IGDB knows but
 * has no game for, are absent from the returned map. When several games share
 * an app id the main game wins, then the lowest IGDB id.
 */
export async function matchSteamGamesByAppIds(
  appIds: string[]
): Promise<Map<string, SearchResponseItem>> {
  const matches = new Map<string, SearchResponseItem>();
  if (appIds.length === 0) return matches;

  const invalid = appIds.find((id) => !/^\d+$/.test(id));
  if (invalid !== undefined) {
    throw new Error(`matchSteamGamesByAppIds: invalid steamAppId "${invalid}"`);
  }

  const quotedUids = appIds.map((id) => `"${id}"`).join(",");
  const query = `
    fields ${EXTERNAL_GAME_FIELDS};
    where external_game_source = ${STEAM_EXTERNAL_GAME_SOURCE_ID} & uid = (${quotedUids});
    limit ${MAX_EXTERNAL_GAME_ROWS};
  `;

  const rows = await queryIgdb({
    operation: "Steam batch match",
    endpoint: "/external_games",
    query,
    rowSchema: ExternalGameRowSchema,
    context: { requested: appIds.length },
  });

  for (const { uid, game } of rows) {
    if (!game) continue;
    const { genres, themes, ...identity } = game;
    const match: SearchResponseItem = {
      ...identity,
      ...readBothCategories({ genres, themes }),
    };
    const current = matches.get(uid);
    if (!current || isPreferredOver(match, current)) matches.set(uid, match);
  }
  return matches;
}
