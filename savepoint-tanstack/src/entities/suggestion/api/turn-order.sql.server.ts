import { Prisma } from "../../../../shared/lib/prisma/client.ts";
import type { SuggestionKind } from "../model";

/** Expects the alias `li` ("LibraryItem") in scope; exposes the alias `p`. */
export function joinPickOfKind(kind: SuggestionKind): Prisma.Sql {
  return Prisma.sql`LEFT JOIN "SuggestionPick" p
    ON p."libraryItemId" = li.id AND p.kind = ${kind}::"SuggestionKind"`;
}

/**
 * Today's earliest still-eligible pick first, then the least recently shown
 * (never shown first), then the oldest added. `COALESCE` matters: a
 * never-shown item has a NULL pick, and NULL sorts before true under DESC.
 */
export function turnOrder(today: string): Prisma.Sql {
  return Prisma.sql`ORDER BY COALESCE(p."lastShownDay" = ${today}::date, false) DESC,
    CASE WHEN p."lastShownDay" = ${today}::date THEN p."shownAt" END ASC,
    p."lastShownDay" ASC NULLS FIRST,
    li."createdAt" ASC,
    li.id ASC`;
}
