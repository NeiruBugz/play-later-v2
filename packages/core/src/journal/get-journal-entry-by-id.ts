import type { PrismaClient } from "../db.js";
import { NotFoundError } from "../errors.js";

import { JOURNAL_ENTRY_READ_ARGS, type JournalTimelineEntry } from "./types.js";

export type { JournalTimelineEntry } from "./types.js";

/**
 * Returns the single note identified by `entryId`, scoped to `userId`.
 *
 * Privacy invariant (errors.md): throws `NotFoundError` for BOTH "entry does
 * not exist" AND "entry belongs to another user". The two cases are not
 * distinguished so callers can't enumerate other users' entry ids.
 */
export async function getJournalEntryById(
  db: PrismaClient,
  userId: string,
  entryId: string,
): Promise<JournalTimelineEntry> {
  const entry = await db.journalEntry.findUnique({
    where: { id: entryId, userId },
    ...JOURNAL_ENTRY_READ_ARGS,
  });

  if (!entry) {
    throw new NotFoundError("Note not found", { entryId });
  }

  return entry;
}
