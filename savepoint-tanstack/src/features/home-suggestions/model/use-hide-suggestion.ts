import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import type { HomeSuggestion } from "@/entities/suggestion";
import { useDeviceToday } from "@/shared/lib/hooks/use-device-today";
import { getUserFacingErrorMessage } from "@/shared/lib/user-facing-error";
import { showUndoToast } from "@/shared/ui/undo-toast";

import type { GetHomeSuggestionsResult } from "../api/get-home-suggestions-fn.worker";
import { hideSuggestionFn } from "../api/hide-suggestion-fn";
import { unhideSuggestionFn } from "../api/unhide-suggestion-fn";
import { HOME_SUGGESTIONS_QUERY_KEY } from "./home-suggestions-query";

const HIDDEN_MESSAGE = "Hidden for 2 weeks";
const QUERY_FILTER = { queryKey: HOME_SUGGESTIONS_QUERY_KEY };

type CachedAnswer = GetHomeSuggestionsResult | undefined;
type HiddenSuggestion = { suggestion: HomeSuggestion; position: number };

export type UseHideSuggestionResult = {
  hide: (libraryItemId: number) => Promise<void>;
  isPending: boolean;
};

function withoutItem(
  answer: CachedAnswer,
  libraryItemId: number
): CachedAnswer {
  if (!answer) return answer;
  return {
    suggestions: answer.suggestions.filter(
      (suggestion) => suggestion.libraryItemId !== libraryItemId
    ),
  };
}

function withItemBack(
  answer: CachedAnswer,
  hidden: HiddenSuggestion
): CachedAnswer {
  if (!answer) return answer;
  const alreadyThere = answer.suggestions.some(
    ({ libraryItemId }) => libraryItemId === hidden.suggestion.libraryItemId
  );
  if (alreadyThere) return answer;
  const suggestions = [...answer.suggestions];
  suggestions.splice(hidden.position, 0, hidden.suggestion);
  return { suggestions };
}

function findHidden(
  queryClient: QueryClient,
  libraryItemId: number
): HiddenSuggestion | undefined {
  for (const [, answer] of queryClient.getQueriesData<GetHomeSuggestionsResult>(
    QUERY_FILTER
  )) {
    const position =
      answer?.suggestions.findIndex(
        (suggestion) => suggestion.libraryItemId === libraryItemId
      ) ?? -1;
    if (answer && position !== -1) {
      return { suggestion: answer.suggestions[position]!, position };
    }
  }
  return undefined;
}

async function refetchSuggestions(queryClient: QueryClient): Promise<void> {
  try {
    await queryClient.invalidateQueries(QUERY_FILTER);
  } catch {
    // A failed refresh leaves the section as it is; the next visit refetches.
  }
}

async function unhide(
  queryClient: QueryClient,
  libraryItemId: number
): Promise<void> {
  try {
    await unhideSuggestionFn({ data: { libraryItemId } });
  } catch (error) {
    toast.error(getUserFacingErrorMessage(error));
  }
  await refetchSuggestions(queryClient);
}

async function hideAndOfferUndo(
  queryClient: QueryClient,
  libraryItemId: number,
  today: string
): Promise<void> {
  await queryClient.cancelQueries(QUERY_FILTER);
  const hidden = findHidden(queryClient, libraryItemId);
  queryClient.setQueriesData<GetHomeSuggestionsResult>(QUERY_FILTER, (answer) =>
    withoutItem(answer, libraryItemId)
  );

  try {
    await hideSuggestionFn({ data: { libraryItemId, today } });
    showUndoToast({
      message: HIDDEN_MESSAGE,
      onUndo: () => void unhide(queryClient, libraryItemId),
    });
  } catch (error) {
    if (hidden) {
      queryClient.setQueriesData<GetHomeSuggestionsResult>(
        QUERY_FILTER,
        (answer) => withItemBack(answer, hidden)
      );
    }
    toast.error(getUserFacingErrorMessage(error));
  }
  await refetchSuggestions(queryClient);
}

/**
 * "Not now" on a suggestion card. The card unmounts on the optimistic removal,
 * so everything after it (toast, Undo, refetch, error) runs on the query
 * client and module functions, never on callbacks owned by a mounted component.
 */
export function useHideSuggestion(): UseHideSuggestionResult {
  const queryClient = useQueryClient();
  const today = useDeviceToday();
  const [isPending, setIsPending] = useState(false);

  const hide = async (libraryItemId: number) => {
    setIsPending(true);
    try {
      await hideAndOfferUndo(queryClient, libraryItemId, today);
    } finally {
      setIsPending(false);
    }
  };

  return { hide, isPending };
}
