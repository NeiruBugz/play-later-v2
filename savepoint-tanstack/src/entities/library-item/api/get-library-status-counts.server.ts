import {
  getLibraryStatusCounts as readCounts,
  type LibraryStatusCounts,
} from "@continue/core/library";

import { prisma } from "@/shared/lib/db.server";

export type {
  LibraryStatusCounts,
  LibraryStatusCountMap,
} from "@continue/core/library";

export async function getLibraryStatusCounts(
  userId: string
): Promise<LibraryStatusCounts> {
  return readCounts(prisma, userId);
}
