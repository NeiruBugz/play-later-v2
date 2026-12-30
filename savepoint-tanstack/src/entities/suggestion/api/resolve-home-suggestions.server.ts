import { resolveHomeSuggestions as resolveHomeSuggestionsCore } from "@continue/core/suggestions";

import { prisma } from "@/shared/lib/db.server";

import type { HomeSuggestion } from "../model";

export async function resolveHomeSuggestions(
  userId: string,
  deviceDay: string
): Promise<HomeSuggestion[]> {
  return resolveHomeSuggestionsCore(prisma, userId, deviceDay);
}
