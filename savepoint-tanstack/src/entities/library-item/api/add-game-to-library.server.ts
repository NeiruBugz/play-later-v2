import {
  addGameToLibrary as addGameToLibraryCore,
  type AddGameToLibraryOptions,
  type AddGameToLibraryResult,
} from "@continue/core/library";

import { prisma } from "@/shared/lib/db.server";

export {
  type AddGameToLibraryOptions,
  type AddGameToLibraryResult,
  createWantLibraryItem,
} from "@continue/core/library";

export async function addGameToLibrary(
  userId: string,
  gameId: string,
  options: AddGameToLibraryOptions = {}
): Promise<AddGameToLibraryResult> {
  return addGameToLibraryCore(prisma, userId, gameId, options);
}
