import { Prisma, type LibraryItem } from "@continue/core/db";

import { prisma } from "@/shared/lib/db.server";
import { mapP2025ToNotFound } from "@/shared/lib/prisma.server";

export type UpdateLibraryItemInput = {
  rating?: number | null;
  platform?: string | null;
};

export async function updateLibraryItem(
  userId: string,
  itemId: number,
  input: UpdateLibraryItemInput
): Promise<LibraryItem> {
  const data: Prisma.LibraryItemUpdateInput = {};
  if (input.rating !== undefined) data.rating = input.rating;
  if (input.platform !== undefined) data.platform = input.platform;

  try {
    return await prisma.libraryItem.update({
      where: { id: itemId, userId },
      data,
    });
  } catch (error) {
    mapP2025ToNotFound(error, "Library item not found", { itemId });
  }
}
