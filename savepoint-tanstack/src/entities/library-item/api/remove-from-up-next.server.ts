import { prisma } from "@/shared/lib/db.server";

import { leaveQueue } from "./up-next-queue.server";

export async function removeFromUpNext(
  userId: string,
  id: number
): Promise<{ position: null }> {
  await prisma.$transaction((tx) => leaveQueue(tx, userId, id));
  return { position: null };
}
