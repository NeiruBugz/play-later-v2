import { prisma } from "@/shared/lib/db.server";
import { NotFoundError } from "@/shared/lib/errors";

import { compactQueueAfter, lockUserQueue } from "./up-next-queue.server";

export async function deleteLibraryItem(
  userId: string,
  itemId: number
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockUserQueue(tx, userId);

    const item = await tx.libraryItem.findFirst({
      where: { id: itemId, userId },
      select: { upNextPosition: true },
    });
    if (!item) {
      throw new NotFoundError("Library item not found", { itemId });
    }

    await tx.libraryItem.delete({ where: { id: itemId } });
    if (item.upNextPosition !== null) {
      await compactQueueAfter(tx, userId, item.upNextPosition);
    }
  });
}
