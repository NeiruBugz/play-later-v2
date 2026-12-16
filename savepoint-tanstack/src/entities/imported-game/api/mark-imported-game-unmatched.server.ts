import { prisma } from "@/shared/lib/db.server";

/**
 * Record a failed lookup: flip the row to `UNMATCHED` and stamp
 * `lookedUpAt = now()`, the same stamp `applyLookupResults` gives an unfound
 * row. That stamp is what separates "needs a match" from "not looked up yet".
 */
export async function markImportedGameUnmatched(
  importedGameId: string
): Promise<void> {
  await prisma.importedGame.update({
    where: { id: importedGameId },
    data: { igdbMatchStatus: "UNMATCHED", lookedUpAt: new Date() },
  });
}
