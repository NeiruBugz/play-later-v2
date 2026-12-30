import { deleteJournalEntry as deleteJournalEntryCore } from "@continue/core/journal";

import { prisma } from "@/shared/lib/db.server";

export async function deleteJournalEntry(
  userId: string,
  entryId: string
): Promise<void> {
  return deleteJournalEntryCore(prisma, userId, entryId);
}
