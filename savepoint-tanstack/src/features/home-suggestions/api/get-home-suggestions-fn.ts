import { createServerFn } from "@tanstack/react-start";

import { requireUserId } from "@/entities/session/api/require-user-id";

import {
  getHomeSuggestionsWorker,
  parseGetHomeSuggestionsInput,
  type GetHomeSuggestionsResult,
} from "./get-home-suggestions-fn.worker";

export const getHomeSuggestionsFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseGetHomeSuggestionsInput(data))
  .handler(async ({ data }): Promise<GetHomeSuggestionsResult> => {
    const userId = await requireUserId();
    return getHomeSuggestionsWorker(userId, data);
  });
