import { z } from "zod";

import {
  bringGameIn,
  bringSteamGameIn,
} from "@/entities/game/api/bring-games-in.server";
import { ensureGameEnrichment } from "@/entities/game/api/ensure-game-enrichment.server";
import { markImportedGameUnmatched } from "@/entities/imported-game/api/mark-imported-game-unmatched.server";
import { addImportedGameToLibrary } from "@/entities/library-item/api/add-imported-game-to-library.server";
import { libraryItemStatusSchema } from "@/entities/library-item/model";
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
 *  3. `addImportedGameToLibrary` adds the game as the chosen status and marks
 *     the row MATCHED in one transaction. A game the user already has throws
 *     `ConflictError` (the row is still marked MATCHED); the modal surfaces
 *     "already in library".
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

  const outcome = await addImportedGameToLibrary({
    userId,
    importedGameId,
    gameId: game.id,
    status,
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
type Game = Awaited<ReturnType<typeof bringGameIn>>;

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
  if (manualIgdbId !== undefined) return bringGameIn(manualIgdbId);

  if (importedGame.gameId) {
    const linked = await prisma.game.findUnique({
      where: { id: importedGame.gameId },
    });
    if (linked) return { ...linked, ...(await ensureGameEnrichment(linked)) };
  }

  const importedGameId = importedGame.id;
  if (!importedGame.storefrontGameId) {
    throw new NeedsManualMatchError(
      "Imported game has no Steam app id — pick the IGDB entry manually.",
      { importedGameId }
    );
  }
  const game = await bringSteamGameIn(importedGame.storefrontGameId);
  if (!game) {
    // Persist UNMATCHED so the row surfaces in the filter, then signal
    // the modal to switch to manual search.
    await markImportedGameUnmatched(importedGameId);
    throw new NeedsManualMatchError(
      "No IGDB match found for this Steam game — pick manually.",
      { importedGameId, steamAppId: importedGame.storefrontGameId }
    );
  }
  return game;
}
