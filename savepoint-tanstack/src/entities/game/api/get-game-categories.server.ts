import { buildGameCategoriesQuery } from "@/shared/api/igdb/queries";
import { queryIgdb } from "@/shared/api/igdb/query-igdb";
import {
  GameCategoriesItemSchema,
  type IgdbCategory,
} from "@/shared/api/igdb/schemas";

export interface GameCategories {
  genres: IgdbCategory[];
  themes: IgdbCategory[];
}

/**
 * Genres and themes IGDB files each game under, keyed by IGDB id. IGDB omits
 * empty lists and unknown ids, so a game missing from the answer maps to empty
 * lists: "checked, none".
 */
export async function getGameCategories(
  igdbIds: number[]
): Promise<Map<number, GameCategories>> {
  const items = await queryIgdb({
    operation: "get-game-categories",
    endpoint: "/games",
    query: buildGameCategoriesQuery(igdbIds),
    rowSchema: GameCategoriesItemSchema,
    context: { igdbIds },
  });

  const answered = new Map(items.map((item) => [item.id, item]));
  return new Map(
    igdbIds.map((igdbId) => [
      igdbId,
      {
        genres: answered.get(igdbId)?.genres ?? [],
        themes: answered.get(igdbId)?.themes ?? [],
      },
    ])
  );
}
