import type { PrismaClient } from "../db.js";

import { leaveQueue } from "./up-next-queue.js";

export async function removeFromUpNext(
  db: PrismaClient,
  userId: string,
  id: number,
): Promise<{ position: null }> {
  await db.$transaction((tx) => leaveQueue(tx, userId, id));
  return { position: null };
}
