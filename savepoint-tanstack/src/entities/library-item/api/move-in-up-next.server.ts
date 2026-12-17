import { prisma } from "@/shared/lib/db.server";

import {
  moveInQueue,
  type MoveInUpNextTarget,
  type UpNextQueueEntry,
} from "./up-next-queue.server";

export async function moveInUpNext(
  userId: string,
  id: number,
  target: MoveInUpNextTarget
): Promise<UpNextQueueEntry[]> {
  return prisma.$transaction((tx) => moveInQueue(tx, userId, id, target));
}
