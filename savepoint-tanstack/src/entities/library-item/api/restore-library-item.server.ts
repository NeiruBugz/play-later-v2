import {
  restoreLibraryItem as restoreLibraryItemCore,
  type RestoreLibraryItemResult,
  type SetLibraryItemStatusUndo,
} from "@continue/core/library";

import { prisma } from "@/shared/lib/db.server";

export { type RestoreLibraryItemResult } from "@continue/core/library";

export async function restoreLibraryItem(
  userId: string,
  id: number,
  undo: SetLibraryItemStatusUndo
): Promise<RestoreLibraryItemResult> {
  return restoreLibraryItemCore(prisma, userId, id, undo);
}
