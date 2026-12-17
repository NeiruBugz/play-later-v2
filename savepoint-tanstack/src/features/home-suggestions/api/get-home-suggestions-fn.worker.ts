import { z } from "zod";

import type { HomeSuggestion } from "@/entities/suggestion";
import { resolveHomeSuggestions } from "@/entities/suggestion/api/resolve-home-suggestions.server";
import { UnauthorizedError } from "@/shared/lib/errors";

import { parseDeviceDay } from "../model/parse-device-day";

const GET_HOME_SUGGESTIONS_SHAPE = z.object({ today: z.string() });

export type GetHomeSuggestionsInput = { today: string };
export type GetHomeSuggestionsResult = { suggestions: HomeSuggestion[] };

export function parseGetHomeSuggestionsInput(
  data: unknown
): GetHomeSuggestionsInput {
  const { today } = GET_HOME_SUGGESTIONS_SHAPE.parse(data);
  return { today: parseDeviceDay(today) };
}

export async function getHomeSuggestionsWorker(
  userId: string | undefined,
  data: unknown
): Promise<GetHomeSuggestionsResult> {
  if (!userId) throw new UnauthorizedError("Sign in required");

  const { today } = parseGetHomeSuggestionsInput(data);
  const suggestions = await resolveHomeSuggestions(userId, today);
  return { suggestions };
}
