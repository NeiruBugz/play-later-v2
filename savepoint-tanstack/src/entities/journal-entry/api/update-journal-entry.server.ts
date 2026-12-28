import {
  updateJournalEntry as updateJournalEntryCore,
  type JournalTimelineEntry,
  type UpdateJournalEntryInput,
} from "@continue/core/journal";

import { prisma } from "@/shared/lib/db.server";

export { type UpdateJournalEntryInput } from "@continue/core/journal";

export async function updateJournalEntry(
  userId: string,
  entryId: string,
  input: UpdateJournalEntryInput
): Promise<JournalTimelineEntry> {
  return updateJournalEntryCore(prisma, userId, entryId, input);
}
