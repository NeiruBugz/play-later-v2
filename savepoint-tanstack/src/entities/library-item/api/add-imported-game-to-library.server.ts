import { prisma } from "@/shared/lib/db.server";
import { ConflictError } from "@/shared/lib/errors";
import { mapP2025ToNotFound } from "@/shared/lib/prisma";

import type {
  LibraryItemStatus,
  Prisma,
} from "../../../../shared/lib/prisma/client.ts";
import { createWantLibraryItem } from "./add-game-to-library.server";
import { setLibraryItemStatusInTx } from "./set-library-item-status.server";
import { lockUserQueue } from "./up-next-queue.server";

const IMPORTED_GAME_PLATFORM = "PC (Microsoft Windows)";

export const MATCHED_SINCE_READ = "MATCHED_SINCE_READ";

export type AddImportedGameInput = {
  userId: string;
  importedGameId: string;
  gameId: string;
  status: LibraryItemStatus;
  /**
   * Background sync: add only while the imported game is still unmatched and
   * linked to `gameId`, as the sync read it. Otherwise someone (e.g. a manual
   * match) changed it since, and this throws `ConflictError` with code
   * `MATCHED_SINCE_READ` instead of overwriting their choice.
   */
  unlessMatchedSinceRead?: boolean;
};

export type AddImportedGameOutcome =
  | { alreadyInLibrary: true }
  | { alreadyInLibrary: false; libraryItemId: number };

/**
 * The one way an imported game, once matched to a catalogue game, enters the
 * library: in one transaction, add the game as `status` (a Playing game opens a
 * play) and mark the imported game `MATCHED` and linked to it. This is the only
 * code that writes `MATCHED`. A game the user already has is left as it is, and
 * the imported game is still marked `MATCHED` so it leaves the "needs work"
 * list. The transaction is the caller's to retry: any failure rolls back both
 * the item and the mark.
 *
 * Takes the per-user queue lock (shared with status changes), so concurrent
 * imports of one user serialize. A racing writer that does not take the lock
 * surfaces as a unique violation on `(userId, gameId)` for the caller to handle.
 */
export function addImportedGameToLibrary(
  input: AddImportedGameInput
): Promise<AddImportedGameOutcome> {
  const { userId, gameId, status } = input;
  return prisma.$transaction(async (tx) => {
    await lockUserQueue(tx, userId);

    const existing = await tx.libraryItem.findUnique({
      where: { userId_gameId: { userId, gameId } },
      select: { id: true },
    });
    await markImportedGameMatched(tx, input);
    if (existing) return { alreadyInLibrary: true } as const;

    let item = await createWantLibraryItem(tx, userId, gameId, {
      platform: IMPORTED_GAME_PLATFORM,
    });
    if (status !== item.status) {
      ({ item } = await setLibraryItemStatusInTx(tx, userId, item.id, status));
    }
    return { alreadyInLibrary: false, libraryItemId: item.id } as const;
  });
}

async function markImportedGameMatched(
  tx: Prisma.TransactionClient,
  {
    userId,
    importedGameId,
    gameId,
    unlessMatchedSinceRead,
  }: AddImportedGameInput
): Promise<void> {
  if (unlessMatchedSinceRead) {
    const { count } = await tx.importedGame.updateMany({
      where: {
        id: importedGameId,
        userId,
        gameId,
        igdbMatchStatus: { in: ["PENDING", "UNMATCHED"] },
      },
      data: { igdbMatchStatus: "MATCHED" },
    });
    if (count === 0) {
      throw new ConflictError("Imported game was matched since it was read", {
        code: MATCHED_SINCE_READ,
        importedGameId,
      });
    }
    return;
  }

  await tx.importedGame
    .update({
      where: { id: importedGameId, userId },
      data: { igdbMatchStatus: "MATCHED", gameId },
    })
    .catch((error: unknown) =>
      mapP2025ToNotFound(error, "Imported game not found", { importedGameId })
    );
}
