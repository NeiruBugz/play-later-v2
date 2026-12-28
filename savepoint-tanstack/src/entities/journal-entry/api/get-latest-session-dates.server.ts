import { getLatestSessionDates as getLatestSessionDatesCore } from "@continue/core/journal";

import { prisma } from "@/shared/lib/db.server";

export async function getLatestSessionDates(
  userId: string,
  gameIds: string[]
): Promise<Map<string, Date>> {
  return getLatestSessionDatesCore(prisma, userId, gameIds);
}
