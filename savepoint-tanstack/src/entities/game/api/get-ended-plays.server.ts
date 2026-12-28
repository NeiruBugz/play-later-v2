import {
  getEndedPlays as getEndedPlaysCore,
  type EndedPlay,
} from "@continue/core/library";

import { prisma } from "@/shared/lib/db.server";

export { type EndedPlay } from "@continue/core/library";

export async function getEndedPlays(
  userId: string,
  gameId: string
): Promise<EndedPlay[]> {
  return getEndedPlaysCore(prisma, userId, gameId);
}
