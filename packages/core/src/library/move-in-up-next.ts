import type { PrismaClient } from "../db.js";

import {
  moveInQueue,
  type MoveInUpNextTarget,
  type UpNextQueueEntry,
} from "./up-next-queue.js";

export async function moveInUpNext(
  db: PrismaClient,
  userId: string,
  id: number,
  target: MoveInUpNextTarget,
): Promise<UpNextQueueEntry[]> {
  return db.$transaction((tx) => moveInQueue(tx, userId, id, target));
}
