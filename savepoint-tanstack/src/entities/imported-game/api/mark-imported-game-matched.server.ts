import type { Prisma } from "../../../../shared/lib/prisma/client.ts";

/**
 * Flip a row to `MATCHED` and link it to the catalogue game inside the
 * caller's transaction, so it leaves the "needs work" list in the same commit
 * that adds the game to the library.
 */
export async function markImportedGameMatchedInTx(
  tx: Prisma.TransactionClient,
  importedGameId: string,
  gameId: string
): Promise<void> {
  await tx.importedGame.update({
    where: { id: importedGameId },
    data: { igdbMatchStatus: "MATCHED", gameId },
  });
}
