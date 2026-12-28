import type { PrismaClient, DoneOutcome, LibraryItem } from "../db.js";

import { NotFoundError, ValidationError } from "../errors.js";

export type SetDoneOutcomeResult = { item: LibraryItem };

export async function setDoneOutcome(
  db: PrismaClient,
  userId: string,
  id: number,
  outcome: DoneOutcome | null,
): Promise<SetDoneOutcomeResult> {
  const owned = await db.libraryItem.findFirst({
    where: { id, userId },
    select: { status: true },
  });
  if (!owned) {
    throw new NotFoundError("Library item not found", { itemId: id });
  }
  if (owned.status !== "DONE") {
    throw new ValidationError("Only a Done game has an outcome", {
      itemId: id,
    });
  }

  const item = await db.libraryItem.update({
    where: { id },
    data: { doneOutcome: outcome },
  });
  return { item };
}
