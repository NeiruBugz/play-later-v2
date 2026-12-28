import {
  getJournalEntryById as getJournalEntryByIdCore,
  type JournalTimelineEntry,
} from "@continue/core/journal";

import { prisma } from "@/shared/lib/db.server";

export { type JournalTimelineEntry } from "@continue/core/journal";

export async function getJournalEntryById(
  userId: string,
  entryId: string
): Promise<JournalTimelineEntry> {
  return getJournalEntryByIdCore(prisma, userId, entryId);
}
