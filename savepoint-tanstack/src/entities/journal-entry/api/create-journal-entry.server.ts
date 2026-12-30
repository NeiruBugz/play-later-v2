import {
  createJournalEntry as createJournalEntryCore,
  type CreateJournalEntryInput,
  type JournalTimelineEntry,
} from "@continue/core/journal";

import { prisma } from "@/shared/lib/db.server";

export {
  type CreateJournalEntryInput,
  TIME_NEEDS_GAME_CODE,
} from "@continue/core/journal";

export async function createJournalEntry(
  userId: string,
  input: CreateJournalEntryInput
): Promise<JournalTimelineEntry> {
  return createJournalEntryCore(prisma, userId, input);
}
