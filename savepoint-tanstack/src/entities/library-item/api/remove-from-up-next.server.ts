import { removeFromUpNext as removeFromUpNextCore } from "@continue/core/library";

import { prisma } from "@/shared/lib/db.server";

export async function removeFromUpNext(
  userId: string,
  id: number
): Promise<{ position: null }> {
  return removeFromUpNextCore(prisma, userId, id);
}
