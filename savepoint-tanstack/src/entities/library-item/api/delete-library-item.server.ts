import { prisma } from "@/shared/lib/db.server";

import { leaveQueue } from "./up-next-queue.server";

export async function deleteLibraryItem(
  userId: string,
  itemId: number
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await leaveQueue(tx, userId, itemId);
    await tx.libraryItem.delete({ where: { id: itemId } });
  });
}
