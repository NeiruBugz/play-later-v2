import type { PrismaClient } from "../db.js";

import { joinQueue } from "./up-next-queue.js";

export async function addToUpNext(
  db: PrismaClient,
  userId: string,
  id: number,
): Promise<{ position: number }> {
  return db.$transaction((tx) => joinQueue(tx, userId, id));
}
