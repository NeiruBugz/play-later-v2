import { prisma } from "@/shared/lib/db.server";
import { mapP2025ToNotFound } from "@/shared/lib/prisma";

export async function deleteJournalEntry(
  userId: string,
  entryId: string
): Promise<void> {
  try {
    await prisma.journalEntry.delete({
      where: { id: entryId, userId },
    });
  } catch (error) {
    mapP2025ToNotFound(error, "Note not found", { entryId });
  }
}
