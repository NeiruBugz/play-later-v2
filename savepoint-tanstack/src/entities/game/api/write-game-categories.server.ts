import type { IgdbCategory } from "@/shared/api/igdb";
import { createLogger } from "@/shared/lib";
import { prisma } from "@/shared/lib/db.server";

import type { GameCategories } from "./get-game-categories.server";

const logger = createLogger({ service: "write-game-categories" });

export interface GameCategoriesToStore extends GameCategories {
  gameId: string;
}

function uniqueByIgdbId(categories: IgdbCategory[]): IgdbCategory[] {
  return [...new Map(categories.map((c) => [c.id, c])).values()].sort(
    (a, b) => a.id - b.id
  );
}

function toCatalogueRows(categories: IgdbCategory[]) {
  return categories.map(({ id, name, slug }) => ({ igdbId: id, name, slug }));
}

/**
 * Store the genres and themes of many games in one transaction: add the
 * categories the catalogue lacks, replace each game's links, and stamp
 * `categoriesFetchedAt` on every game, including games with no categories
 * ("checked, none"). Returns the stamp so callers can update games they hold.
 *
 * Categories and games are written in a fixed order (IGDB id, game id), so two
 * overlapping batches running at once queue behind each other on the unique
 * indexes instead of deadlocking.
 *
 * A category whose name or slug already belongs to a legacy row under another
 * IGDB id is skipped with a warning; the game keeps its other links.
 */
export async function writeGameCategories(
  unorderedRows: GameCategoriesToStore[]
): Promise<Date> {
  const categoriesFetchedAt = new Date();
  if (unorderedRows.length === 0) return categoriesFetchedAt;

  const rows = [...unorderedRows].sort((a, b) =>
    a.gameId < b.gameId ? -1 : a.gameId > b.gameId ? 1 : 0
  );

  const gameIds = rows.map((row) => row.gameId);
  const genres = uniqueByIgdbId(rows.flatMap((row) => row.genres));
  const themes = uniqueByIgdbId(rows.flatMap((row) => row.themes));

  await prisma.$transaction(async (tx) => {
    await tx.genre.createMany({
      data: toCatalogueRows(genres),
      skipDuplicates: true,
    });
    await tx.theme.createMany({
      data: toCatalogueRows(themes),
      skipDuplicates: true,
    });

    const genreIdsByIgdbId = new Map(
      (
        await tx.genre.findMany({
          where: { igdbId: { in: genres.map((g) => g.id) } },
          select: { id: true, igdbId: true },
        })
      ).map((genre) => [genre.igdbId, genre.id])
    );
    const themeIdsByIgdbId = new Map(
      (
        await tx.theme.findMany({
          where: { igdbId: { in: themes.map((t) => t.id) } },
          select: { id: true, igdbId: true },
        })
      ).map((theme) => [theme.igdbId, theme.id])
    );

    const skippedGenres = genres.filter((g) => !genreIdsByIgdbId.has(g.id));
    const skippedThemes = themes.filter((t) => !themeIdsByIgdbId.has(t.id));
    if (skippedGenres.length > 0 || skippedThemes.length > 0) {
      logger.warn(
        { skippedGenres, skippedThemes },
        "Categories skipped: name or slug belongs to another catalogue row"
      );
    }

    await tx.gameGenre.deleteMany({ where: { gameId: { in: gameIds } } });
    await tx.gameTheme.deleteMany({ where: { gameId: { in: gameIds } } });
    await tx.gameGenre.createMany({
      data: rows.flatMap(({ gameId, genres: gameGenres }) =>
        uniqueByIgdbId(gameGenres).flatMap((genre) => {
          const genreId = genreIdsByIgdbId.get(genre.id);
          return genreId ? [{ gameId, genreId }] : [];
        })
      ),
      skipDuplicates: true,
    });
    await tx.gameTheme.createMany({
      data: rows.flatMap(({ gameId, themes: gameThemes }) =>
        uniqueByIgdbId(gameThemes).flatMap((theme) => {
          const themeId = themeIdsByIgdbId.get(theme.id);
          return themeId ? [{ gameId, themeId }] : [];
        })
      ),
      skipDuplicates: true,
    });
    await tx.game.updateMany({
      where: { id: { in: gameIds } },
      data: { categoriesFetchedAt },
    });
  });

  return categoriesFetchedAt;
}
