import {
  getLibraryItemsByIgdbIds as getLibraryItemsByIgdbIdsCore,
  type LibraryStateByIgdbId,
} from "@continue/core/library";

import { prisma } from "@/shared/lib/db.server";

export {
  type LibraryStateForGame,
  type LibraryStateByIgdbId,
} from "@continue/core/library";

export async function getLibraryItemsByIgdbIds(
  userId: string,
  igdbIds: number[]
): Promise<LibraryStateByIgdbId> {
  return getLibraryItemsByIgdbIdsCore(prisma, userId, igdbIds);
}
