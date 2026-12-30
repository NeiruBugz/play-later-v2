import { getLibrary as readLibrary } from "@continue/core/library";

import { prisma } from "@/shared/lib/db.server";

import type { GetLibraryFilters, GetLibraryResult } from "../model/types";

export type {
  GetLibraryFilters,
  GetLibraryResult,
  LibraryItemWithGame,
} from "../model/types";

export async function getLibrary(
  userId: string,
  filters: GetLibraryFilters
): Promise<GetLibraryResult> {
  return readLibrary(prisma, userId, filters);
}
