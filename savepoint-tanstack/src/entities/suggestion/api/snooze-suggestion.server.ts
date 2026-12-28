import {
  snoozeSuggestion as snoozeSuggestionCore,
  unsnoozeSuggestion as unsnoozeSuggestionCore,
} from "@continue/core/suggestions";

import { prisma } from "@/shared/lib/db.server";

export async function snoozeSuggestion(
  userId: string,
  libraryItemId: number,
  day: string
): Promise<void> {
  return snoozeSuggestionCore(prisma, userId, libraryItemId, day);
}

export async function unsnoozeSuggestion(
  userId: string,
  libraryItemId: number
): Promise<void> {
  return unsnoozeSuggestionCore(prisma, userId, libraryItemId);
}
