import type { PrismaClient } from "../db.js";
import { ConflictError, NotFoundError } from "../errors.js";

import { leaveQueue, lockUserQueue } from "./up-next-queue.js";

export const UNDO_ADD_WINDOW_MS = 60_000;

export const UNDO_ADD_UNAVAILABLE = "UNDO_ADD_UNAVAILABLE";

export async function undoAddGame(
  db: PrismaClient,
  userId: string,
  libraryItemId: number,
): Promise<void> {
  await db.$transaction(async (tx) => {
    await lockUserQueue(tx, userId);

    const item = await tx.libraryItem.findFirst({
      where: { id: libraryItemId, userId },
      select: {
        createdAt: true,
        gameId: true,
        _count: { select: { playthroughs: true } },
      },
    });
    if (!item) {
      throw new NotFoundError("Library item not found", { libraryItemId });
    }

    const notes = await tx.journalEntry.findMany({
      where: {
        userId,
        OR: [{ libraryItemId }, { gameId: item.gameId }],
      },
      select: { prompt: true },
    });
    const isRecent = Date.now() - item.createdAt.getTime() < UNDO_ADD_WINDOW_MS;
    const hasPlays = item._count.playthroughs > 0;
    const hasOtherNotes = notes.some((entry) => entry.prompt !== "WHY");
    if (!isRecent || hasPlays || hasOtherNotes) {
      throw new ConflictError("This add can no longer be undone", {
        code: UNDO_ADD_UNAVAILABLE,
        libraryItemId,
      });
    }

    await leaveQueue(tx, userId, libraryItemId);
    await tx.journalEntry.deleteMany({
      where: {
        userId,
        prompt: "WHY",
        OR: [{ libraryItemId }, { gameId: item.gameId }],
      },
    });
    await tx.libraryItem.delete({ where: { id: libraryItemId } });
  });
}
