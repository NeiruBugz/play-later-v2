import { z } from "zod";

import { ensureGamesEnrichment } from "@/entities/game/api/ensure-game-enrichment.server";
import {
  upsertGameFromIgdb,
  upsertGameFromIgdbPayload,
} from "@/entities/game/api/upsert-game.server";
import { markImportedGameMatchedInTx } from "@/entities/imported-game/api/mark-imported-game-matched.server";
import { markImportedGameUnmatched } from "@/entities/imported-game/api/mark-imported-game-unmatched.server";
import { createWantLibraryItem } from "@/entities/library-item/api/add-game-to-library.server";
import { setLibraryItemStatusInTx } from "@/entities/library-item/api/set-library-item-status.server";
import { lockUserQueue } from "@/entities/library-item/api/up-next-queue.server";
import { libraryItemStatusSchema } from "@/entities/library-item/model";
import { matchSteamGameByAppId } from "@/shared/api/igdb";
import { prisma } from "@/shared/lib/db.server";
import {
  ConflictError,
  NotFoundError,
  UnauthorizedError,
} from "@/shared/lib/errors";

import { NeedsManualMatchError } from "./errors";

export const IMPORT_GAME_TO_LIBRARY_INPUT = z.object({
  importedGameId: z.string().min(1),
  status: libraryItemStatusSchema,
  manualIgdbId: z.number().int().positive().optional(),
});

export type ImportGameToLibraryInput = z.infer<
  typeof IMPORT_GAME_TO_LIBRARY_INPUT
>;

export type ImportGameToLibraryResult = {
  libraryItemId: number;
  gameId: string;
  gameSlug: string;
};

/**
 * Worker for the combined "match + add to library" action.
 *
 * Flow:
 *  1. Two-step ownership read on the imported-game row.
 *  2. Resolve the catalogue `Game` (manual pick, the row's own `gameId`, or an
 *     auto-match; see `resolveGame`).
 *  3. Ensure the game's enrichment.
 *  4. In one transaction: refuse if the user already has a LibraryItem for
 *     this game (throws `ConflictError` after flipping MATCHED; the modal
 *     surfaces "already in library"); otherwise create the LibraryItem (WANT),
 *     move it to the chosen status through `setLibraryItemStatusInTx` (so a
 *     PLAYING import opens a play), and flip `igdbMatchStatus: MATCHED`.
 */
export async function importGameToLibraryWorker(
  userId: string | undefined,
  data: unknown
): Promise<ImportGameToLibraryResult> {
  if (!userId) {
    throw new UnauthorizedError("Sign in required to import games");
  }

  const parsed = IMPORT_GAME_TO_LIBRARY_INPUT.parse(data);
  const { importedGameId, status, manualIgdbId } = parsed;

  const importedGame = await prisma.importedGame.findUnique({
    where: { id: importedGameId },
  });
  if (
    !importedGame ||
    importedGame.userId !== userId ||
    importedGame.deletedAt !== null
  ) {
    throw new NotFoundError("Imported game not found", { importedGameId });
  }

  const game = await resolveGame(importedGame, manualIgdbId);
  await ensureGamesEnrichment([game]);

  // One transaction: library item, status change and MATCHED flip commit or
  // roll back together, so a retry after a failure starts from a clean slate.
  // The per-user advisory lock (shared with status changes) serialises
  // concurrent imports of the same game.
  const outcome = await prisma.$transaction(async (tx) => {
    await lockUserQueue(tx, userId);

    const existing = await tx.libraryItem.findUnique({
      where: { userId_gameId: { userId, gameId: game.id } },
      select: { id: true },
    });
    // Flip the imported-game status either way so the row leaves the
    // "needs work" tab — the import intent already succeeded once.
    await markImportedGameMatchedInTx(tx, importedGameId, game.id);
    if (existing) return { alreadyInLibrary: true } as const;

    let item = await createWantLibraryItem(tx, userId, game.id, {
      platform: "PC (Microsoft Windows)",
    });
    if (status !== item.status) {
      ({ item } = await setLibraryItemStatusInTx(tx, userId, item.id, status));
    }
    return { alreadyInLibrary: false, libraryItemId: item.id } as const;
  });

  if (outcome.alreadyInLibrary) {
    throw new ConflictError("Game is already in your library", {
      gameId: game.id,
    });
  }

  return {
    libraryItemId: outcome.libraryItemId,
    gameId: game.id,
    gameSlug: game.slug,
  };
}

type ImportedGameRow = {
  id: string;
  gameId: string | null;
  storefrontGameId: string | null;
};
type Game = Awaited<ReturnType<typeof upsertGameFromIgdb>>;

/**
 * Resolve the catalogue game to add. Three sources, in order:
 *   1. Caller-supplied `manualIgdbId` (user picked from search).
 *   2. The row's own `gameId`, set when the background sync found the game.
 *   3. Auto-match via Steam App ID -> IGDB external_games, otherwise
 *      `NeedsManualMatchError` so the UI falls back to manual search.
 */
async function resolveGame(
  importedGame: ImportedGameRow,
  manualIgdbId: number | undefined
): Promise<Game> {
  if (manualIgdbId !== undefined) return upsertGameFromIgdb(manualIgdbId);

  if (importedGame.gameId) {
    const linked = await prisma.game.findUnique({
      where: { id: importedGame.gameId },
    });
    if (linked) return linked;
  }

  const importedGameId = importedGame.id;
  if (!importedGame.storefrontGameId) {
    throw new NeedsManualMatchError(
      "Imported game has no Steam app id — pick the IGDB entry manually.",
      { importedGameId }
    );
  }
  const match = await matchSteamGameByAppId(importedGame.storefrontGameId);
  if (!match) {
    // Persist UNMATCHED so the row surfaces in the filter, then signal
    // the modal to switch to manual search.
    await markImportedGameUnmatched(importedGameId);
    throw new NeedsManualMatchError(
      "No IGDB match found for this Steam game — pick manually.",
      { importedGameId, steamAppId: importedGame.storefrontGameId }
    );
  }
  return upsertGameFromIgdbPayload(match);
}
