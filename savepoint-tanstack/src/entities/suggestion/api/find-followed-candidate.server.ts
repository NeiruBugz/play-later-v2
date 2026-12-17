import { Prisma } from "../../../../shared/lib/prisma/client.ts";
import { FOLLOWED_WINDOW_DAYS, type SuggestionPersonStatus } from "../model";
import { eligibleBacklogItem } from "./eligibility.sql.server";
import type { FindSuggestionCandidate } from "./suggestion-search.type";
import { joinPickOfKind, turnOrder } from "./turn-order.sql.server";

type FollowedRow = {
  libraryItemId: number;
  slug: string;
  title: string;
  coverImage: string | null;
  timeToCreditsSeconds: number | null;
  personName: string;
  personStatus: SuggestionPersonStatus;
};

const BLANK_CHARACTERS = Prisma.sql`E' \t\r\n'`;

/**
 * The name a profile shows, as `getDisplayName` builds it: a trimmed name that
 * is not email-shaped, else the username. Email-shaped text is never a name.
 */
const FOLLOWEE_NAME = Prisma.sql`COALESCE(
  CASE WHEN fu.name LIKE '%@%' THEN NULL ELSE NULLIF(btrim(fu.name, ${BLANK_CHARACTERS}), '') END,
  CASE WHEN fu.username LIKE '%@%' THEN NULL ELSE fu.username END
)`;

const FOLLOWEE_STATUS_CHANGED_AT = Prisma.sql`COALESCE(fli."statusChangedAt", fli."createdAt")`;

/**
 * One followed candidate: an owned Want game that a public person the user
 * follows is playing or has finished within the window. Only the person's
 * status and name leave the query.
 */
export const findFollowedCandidate: FindSuggestionCandidate = async (
  tx,
  { userId, today, excludedLibraryItemIds }
) => {
  const rows = await tx.$queryRaw<FollowedRow[]>(Prisma.sql`
    SELECT li.id AS "libraryItemId", g.slug, g.title, g."coverImage",
      g."timeToCreditsSeconds", followee.name AS "personName", followee.status AS "personStatus"
    FROM "LibraryItem" li
    JOIN "Game" g ON g.id = li."gameId"
    JOIN LATERAL (
      SELECT fli.status::text AS status, ${FOLLOWEE_NAME} AS name
      FROM "Follow" f
      JOIN "user" fu ON fu.id = f."followingId" AND fu."isPublicProfile"
      JOIN "LibraryItem" fli ON fli."userId" = fu.id AND fli."gameId" = li."gameId"
      WHERE f."followerId" = ${userId}
        AND fli.status IN ('PLAYING', 'DONE')
        AND ${FOLLOWEE_STATUS_CHANGED_AT} >= ${today}::date - ${FOLLOWED_WINDOW_DAYS}::int
        AND ${FOLLOWEE_NAME} IS NOT NULL
      ORDER BY ${FOLLOWEE_STATUS_CHANGED_AT} DESC, fli.id DESC
      LIMIT 1
    ) followee ON true
    ${joinPickOfKind("FOLLOWED")}
    WHERE ${eligibleBacklogItem(userId, today)}
      AND li.id <> ALL(${excludedLibraryItemIds}::int[])
    ${turnOrder(today)}
    LIMIT 1`);

  const row = rows[0];
  if (!row) return null;
  return {
    libraryItemId: row.libraryItemId,
    kind: "FOLLOWED",
    game: {
      slug: row.slug,
      title: row.title,
      coverImage: row.coverImage,
      timeToCreditsSeconds: row.timeToCreditsSeconds,
    },
    reason: {
      kind: "FOLLOWED",
      personName: row.personName,
      personStatus: row.personStatus,
    },
  };
};
