import type { PrismaClient } from "../db.js";
import { NotFoundError } from "../errors.js";

import { SNOOZE_DAYS } from "./model.js";

function libraryItemNotFound(libraryItemId: number): NotFoundError {
  return new NotFoundError("Library item not found", { itemId: libraryItemId });
}

/**
 * Hides a backlog item from suggestions for SNOOZE_DAYS, counted from the
 * device day (`day`, "YYYY-MM-DD"). The date is added in SQL on a `date`, so
 * no time zone can shift it. A missing or foreign item writes nothing.
 */
export async function snoozeSuggestion(
  db: PrismaClient,
  userId: string,
  libraryItemId: number,
  day: string,
): Promise<void> {
  const written = await db.$executeRaw`
    INSERT INTO "SuggestionSnooze" ("libraryItemId", "hiddenUntil")
    SELECT li.id, ${day}::date + ${SNOOZE_DAYS}::int
    FROM "LibraryItem" li
    WHERE li.id = ${libraryItemId} AND li."userId" = ${userId}
    ON CONFLICT ("libraryItemId") DO UPDATE
      SET "hiddenUntil" = EXCLUDED."hiddenUntil"`;
  if (written === 0) throw libraryItemNotFound(libraryItemId);
}

/**
 * Lifts a snooze. Throws NotFoundError when nothing was deleted: a missing or
 * foreign item, or an owned item that has no snooze.
 */
export async function unsnoozeSuggestion(
  db: PrismaClient,
  userId: string,
  libraryItemId: number,
): Promise<void> {
  const { count } = await db.suggestionSnooze.deleteMany({
    where: { libraryItemId, libraryItem: { userId } },
  });
  if (count === 0) throw libraryItemNotFound(libraryItemId);
}
