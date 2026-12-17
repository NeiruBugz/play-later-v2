import { createServerFn } from "@tanstack/react-start";

import { requireUserId } from "@/entities/session/api/require-user-id";

import {
  parseUnhideSuggestionInput,
  unhideSuggestionWorker,
  type UnhideSuggestionResult,
} from "./unhide-suggestion-fn.worker";

export const unhideSuggestionFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseUnhideSuggestionInput(data))
  .handler(async ({ data }): Promise<UnhideSuggestionResult> => {
    const userId = await requireUserId();
    return unhideSuggestionWorker(userId, data);
  });
