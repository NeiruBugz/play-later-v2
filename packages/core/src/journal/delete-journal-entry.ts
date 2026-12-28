import type { PrismaClient } from "../db.js";
import { mapP2025ToNotFound } from "../prisma.js";

export async function deleteJournalEntry(
  db: PrismaClient,
  userId: string,
  entryId: string,
): Promise<void> {
  try {
    await db.journalEntry.delete({
      where: { id: entryId, userId },
    });
  } catch (error) {
    mapP2025ToNotFound(error, "Note not found", { entryId });
  }
}
