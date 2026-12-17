import { prisma } from "@/shared/lib/db.server";

import { joinQueue } from "./up-next-queue.server";

export async function addToUpNext(
  userId: string,
  id: number
): Promise<{ position: number }> {
  return prisma.$transaction((tx) => joinQueue(tx, userId, id));
}
