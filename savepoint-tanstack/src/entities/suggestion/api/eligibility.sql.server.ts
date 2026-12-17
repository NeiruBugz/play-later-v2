import { Prisma } from "../../../../shared/lib/prisma/client.ts";

const RELEASE_DAY_IN_STORED_UTC = Prisma.sql`g."releaseDate"::date`;

/**
 * Last calendar day of the release period, in the stored UTC day. A null
 * precision is read as an exact day. TBA never reaches this expression.
 */
const RELEASE_PERIOD_END = Prisma.sql`CASE g."releaseDatePrecision"
  WHEN 'MONTH' THEN (date_trunc('month', ${RELEASE_DAY_IN_STORED_UTC}) + interval '1 month' - interval '1 day')::date
  WHEN 'QUARTER' THEN (date_trunc('month', ${RELEASE_DAY_IN_STORED_UTC}) + interval '3 months' - interval '1 day')::date
  WHEN 'YEAR' THEN (date_trunc('year', ${RELEASE_DAY_IN_STORED_UTC}) + interval '1 year' - interval '1 day')::date
  ELSE ${RELEASE_DAY_IN_STORED_UTC}
END`;

/**
 * "Released as of the device day". Stricter than `isUpcomingRelease`: a game
 * with no release date is not released here.
 */
export function releasedBefore(today: string): Prisma.Sql {
  return Prisma.sql`g."releaseDate" IS NOT NULL
    AND g."releaseDatePrecision" IS DISTINCT FROM 'TBA'
    AND ${RELEASE_PERIOD_END} < ${today}::date`;
}

/**
 * Backlog eligibility shared by every suggestion kind. Expects the aliases
 * `li` ("LibraryItem") and `g` ("Game") to be in scope.
 */
export function eligibleBacklogItem(userId: string, today: string): Prisma.Sql {
  return Prisma.sql`li."userId" = ${userId}
    AND li.status = 'WANT'
    AND li."isOwned"
    AND li."upNextPosition" IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM "SuggestionSnooze" sn
      WHERE sn."libraryItemId" = li.id AND sn."hiddenUntil" > ${today}::date
    )
    AND ${releasedBefore(today)}`;
}
