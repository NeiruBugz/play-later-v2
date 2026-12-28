import {
  moveInUpNext as moveInUpNextCore,
  type MoveInUpNextTarget,
  type UpNextQueueEntry,
} from "@continue/core/library";

import { prisma } from "@/shared/lib/db.server";

export async function moveInUpNext(
  userId: string,
  id: number,
  target: MoveInUpNextTarget
): Promise<UpNextQueueEntry[]> {
  return moveInUpNextCore(prisma, userId, id, target);
}
