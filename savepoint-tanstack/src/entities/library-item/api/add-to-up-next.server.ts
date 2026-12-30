import { addToUpNext as addToUpNextCore } from "@continue/core/library";

import { prisma } from "@/shared/lib/db.server";

export async function addToUpNext(
  userId: string,
  id: number
): Promise<{ position: number }> {
  return addToUpNextCore(prisma, userId, id);
}
