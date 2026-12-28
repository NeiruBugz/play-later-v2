import { undoAddGame as undoAddGameCore } from "@continue/core/library";

import { prisma } from "@/shared/lib/db.server";

export {
  UNDO_ADD_WINDOW_MS,
  UNDO_ADD_UNAVAILABLE,
} from "@continue/core/library";

export async function undoAddGame(
  userId: string,
  libraryItemId: number
): Promise<void> {
  return undoAddGameCore(prisma, userId, libraryItemId);
}
