import { z } from "zod";

import { snoozeSuggestion } from "@/entities/suggestion/api/snooze-suggestion.server";
import { UnauthorizedError } from "@/shared/lib/errors";

import { parseDeviceDay } from "../model/parse-device-day";

const HIDE_SUGGESTION_SHAPE = z.object({
  libraryItemId: z.number().int().positive(),
  today: z.string(),
});

export type HideSuggestionInput = z.infer<typeof HIDE_SUGGESTION_SHAPE>;
export type HideSuggestionResult = { ok: true };

export function parseHideSuggestionInput(data: unknown): HideSuggestionInput {
  const { libraryItemId, today } = HIDE_SUGGESTION_SHAPE.parse(data);
  return { libraryItemId, today: parseDeviceDay(today) };
}

export async function hideSuggestionWorker(
  userId: string | undefined,
  data: unknown
): Promise<HideSuggestionResult> {
  if (!userId) throw new UnauthorizedError("Sign in required");

  const { libraryItemId, today } = parseHideSuggestionInput(data);
  await snoozeSuggestion(userId, libraryItemId, today);
  return { ok: true };
}
