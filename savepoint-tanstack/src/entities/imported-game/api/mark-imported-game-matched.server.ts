import type { Prisma } from "../../../../shared/lib/prisma/client.ts";

/**
 * Flip a row to `MATCHED` and link it to the catalogue game inside the
 * caller's transaction, so it leaves the "needs work" list in the same commit
 * that adds the game to the library. Unconditional: the user's own pick wins
 * over whatever the row linked to before.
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

/**
 * Background-sync variant: flip the row to `MATCHED` only if it still links to
 * `expectedGameId` and nothing has matched it since the sync read it. Returns
 * `false` when another writer (e.g. a manual match) got there first, so the
 * caller can skip the add instead of overwriting the user's choice.
 */
export async function markImportedGameMatchedIfUnchangedInTx(
  tx: Prisma.TransactionClient,
  importedGameId: string,
  expectedGameId: string
): Promise<boolean> {
  const { count } = await tx.importedGame.updateMany({
    where: {
      id: importedGameId,
      gameId: expectedGameId,
      igdbMatchStatus: { in: ["PENDING", "UNMATCHED"] },
    },
    data: { igdbMatchStatus: "MATCHED" },
  });
  return count === 1;
}
