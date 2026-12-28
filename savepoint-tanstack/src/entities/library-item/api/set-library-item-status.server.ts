import type { DoneOutcome, LibraryItemStatus } from "@continue/core/db";
import {
  setLibraryItemStatus as setLibraryItemStatusCore,
  type SetLibraryItemStatusResult,
} from "@continue/core/library";

import { prisma } from "@/shared/lib/db.server";

export {
  type LibraryItemStatusSnapshot,
  type SetLibraryItemStatusUndo,
  type SetLibraryItemStatusResult,
  setLibraryItemStatusInTx,
} from "@continue/core/library";

export async function setLibraryItemStatus(
  userId: string,
  id: number,
  to: LibraryItemStatus,
  doneOutcome?: DoneOutcome
): Promise<SetLibraryItemStatusResult> {
  return setLibraryItemStatusCore(prisma, userId, id, to, doneOutcome);
}
