import { z } from "zod";

import { unsnoozeSuggestion } from "@/entities/suggestion/api/snooze-suggestion.server";
import { UnauthorizedError } from "@/shared/lib/errors";

const UNHIDE_SUGGESTION_INPUT = z.object({
  libraryItemId: z.number().int().positive(),
});

export type UnhideSuggestionResult = { ok: true };

export function parseUnhideSuggestionInput(data: unknown): {
  libraryItemId: number;
} {
  return UNHIDE_SUGGESTION_INPUT.parse(data);
}

export async function unhideSuggestionWorker(
  userId: string | undefined,
  data: unknown
): Promise<UnhideSuggestionResult> {
  if (!userId) throw new UnauthorizedError("Sign in required");

  const { libraryItemId } = parseUnhideSuggestionInput(data);
  await unsnoozeSuggestion(userId, libraryItemId);
  return { ok: true };
}
