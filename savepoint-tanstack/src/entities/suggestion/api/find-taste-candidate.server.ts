import { Prisma } from "../../../../shared/lib/prisma/client.ts";
import { TASTE_MIN_AVG_RATING, TASTE_MIN_RATED } from "../model";
import { eligibleBacklogItem } from "./eligibility.sql.server";
import type { FindSuggestionCandidate } from "./suggestion-search.type";
import { joinPickOfKind, turnOrder } from "./turn-order.sql.server";

type TasteRow = {
  libraryItemId: number;
  slug: string;
  title: string;
  coverImage: string | null;
  timeToCreditsSeconds: number | null;
  categoryName: string;
};

/**
 * One taste candidate: an owned Want game from a genre or theme the person
 * rates highly. Only games whose categories were fetched count, on both sides.
 */
export const findTasteCandidate: FindSuggestionCandidate = async (
  tx,
  { userId, today, excludedLibraryItemIds }
) => {
  const rows = await tx.$queryRaw<TasteRow[]>(Prisma.sql`
    WITH rated_categories AS (
      SELECT 'genre' AS source, gg."genreId" AS "categoryId", rated.rating
      FROM "LibraryItem" rated
      JOIN "Game" rg ON rg.id = rated."gameId" AND rg."categoriesFetchedAt" IS NOT NULL
      JOIN "GameGenre" gg ON gg."gameId" = rg.id
      WHERE rated."userId" = ${userId} AND rated.rating IS NOT NULL
      UNION ALL
      SELECT 'theme', gt."themeId", rated.rating
      FROM "LibraryItem" rated
      JOIN "Game" rg ON rg.id = rated."gameId" AND rg."categoriesFetchedAt" IS NOT NULL
      JOIN "GameTheme" gt ON gt."gameId" = rg.id
      WHERE rated."userId" = ${userId} AND rated.rating IS NOT NULL
    ),
    liked AS (
      SELECT rc.source, rc."categoryId",
        COALESCE(ge.name, th.name) AS name,
        COUNT(*) AS "ratedCount",
        AVG(rc.rating) AS "averageRating"
      FROM rated_categories rc
      LEFT JOIN "Genre" ge ON rc.source = 'genre' AND ge.id = rc."categoryId"
      LEFT JOIN "Theme" th ON rc.source = 'theme' AND th.id = rc."categoryId"
      GROUP BY rc.source, rc."categoryId", COALESCE(ge.name, th.name)
      HAVING COUNT(*) >= ${TASTE_MIN_RATED} AND AVG(rc.rating) >= ${TASTE_MIN_AVG_RATING}
    ),
    candidate_categories AS (
      SELECT gg."gameId", 'genre' AS source, gg."genreId" AS "categoryId" FROM "GameGenre" gg
      UNION ALL
      SELECT gt."gameId", 'theme', gt."themeId" FROM "GameTheme" gt
    ),
    best_reason AS (
      SELECT li.id AS "libraryItemId", l.name AS "categoryName",
        row_number() OVER (
          PARTITION BY li.id
          ORDER BY l."averageRating" DESC, l."ratedCount" DESC, l.name ASC
        ) AS rank
      FROM "LibraryItem" li
      JOIN "Game" g ON g.id = li."gameId"
      JOIN candidate_categories cc ON cc."gameId" = g.id
      JOIN liked l ON l.source = cc.source AND l."categoryId" = cc."categoryId"
      WHERE ${eligibleBacklogItem(userId, today)}
        AND g."categoriesFetchedAt" IS NOT NULL
        AND li.id <> ALL(${excludedLibraryItemIds}::int[])
    )
    SELECT li.id AS "libraryItemId", g.slug, g.title, g."coverImage",
      g."timeToCreditsSeconds", br."categoryName"
    FROM best_reason br
    JOIN "LibraryItem" li ON li.id = br."libraryItemId"
    JOIN "Game" g ON g.id = li."gameId"
    ${joinPickOfKind("TASTE")}
    WHERE br.rank = 1
    ${turnOrder(today)}
    LIMIT 1`);

  const row = rows[0];
  if (!row) return null;
  return {
    libraryItemId: row.libraryItemId,
    kind: "TASTE",
    game: {
      slug: row.slug,
      title: row.title,
      coverImage: row.coverImage,
      timeToCreditsSeconds: row.timeToCreditsSeconds,
    },
    reason: { kind: "TASTE", categoryName: row.categoryName },
  };
};
