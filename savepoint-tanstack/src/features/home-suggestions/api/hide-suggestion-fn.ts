import { createServerFn } from "@tanstack/react-start";

import { requireUserId } from "@/entities/session/api/require-user-id";

import {
  hideSuggestionWorker,
  parseHideSuggestionInput,
  type HideSuggestionResult,
} from "./hide-suggestion-fn.worker";

export const hideSuggestionFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseHideSuggestionInput(data))
  .handler(async ({ data }): Promise<HideSuggestionResult> => {
    const userId = await requireUserId();
    return hideSuggestionWorker(userId, data);
  });
