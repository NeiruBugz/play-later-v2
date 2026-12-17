import { Prisma } from "../../../../shared/lib/prisma/client.ts";
import { SHORT_MAX_EVENINGS } from "../model";
import { eligibleBacklogItem } from "./eligibility.sql.server";
import type { FindSuggestionCandidate } from "./suggestion-search.type";
import { joinPickOfKind, turnOrder } from "./turn-order.sql.server";

const SECONDS_PER_MINUTE = 60;
const HALF_EVENING_STEPS_PER_EVENING = 2;

/**
 * `formatEvenings` rounds half up, so a game is "at most N evenings" exactly
 * when twice its length is under (2N + 1) evenings. Compared in bigint so a
 * huge stored length or evening setting cannot overflow int4.
 */
export const SHORT_FOR_THE_PERSON = Prisma.sql`g."timeToCreditsSeconds" > 0
  AND ${HALF_EVENING_STEPS_PER_EVENING}::bigint * g."timeToCreditsSeconds"
    < ${HALF_EVENING_STEPS_PER_EVENING * SHORT_MAX_EVENINGS + 1}::bigint
      * ${SECONDS_PER_MINUTE}::bigint * u."eveningMinutes"`;

type ShortRow = {
  libraryItemId: number;
  slug: string;
  title: string;
  coverImage: string | null;
  timeToCreditsSeconds: number;
};

/**
 * One short candidate: an owned Want game that takes at most
 * `SHORT_MAX_EVENINGS` of the person's own evenings to reach the credits.
 */
export const findShortCandidate: FindSuggestionCandidate = async (
  tx,
  { userId, today, excludedLibraryItemIds }
) => {
  const rows = await tx.$queryRaw<ShortRow[]>(Prisma.sql`
    SELECT li.id AS "libraryItemId", g.slug, g.title, g."coverImage",
      g."timeToCreditsSeconds"
    FROM "LibraryItem" li
    JOIN "Game" g ON g.id = li."gameId"
    JOIN "user" u ON u.id = li."userId"
    ${joinPickOfKind("SHORT")}
    WHERE ${eligibleBacklogItem(userId, today)}
      AND ${SHORT_FOR_THE_PERSON}
      AND li.id <> ALL(${excludedLibraryItemIds}::int[])
    ${turnOrder(today)}
    LIMIT 1`);

  const row = rows[0];
  if (!row) return null;
  return {
    libraryItemId: row.libraryItemId,
    kind: "SHORT",
    game: {
      slug: row.slug,
      title: row.title,
      coverImage: row.coverImage,
      timeToCreditsSeconds: row.timeToCreditsSeconds,
    },
    reason: { kind: "SHORT" },
  };
};
