import { queryOptions } from "@tanstack/react-query";

import { getHomeSuggestionsFn } from "../api/get-home-suggestions-fn";

export const HOME_SUGGESTIONS_QUERY_KEY = ["home-suggestions"] as const;

export const homeSuggestionsQueryOptions = (today: string) =>
  queryOptions({
    queryKey: [...HOME_SUGGESTIONS_QUERY_KEY, today],
    queryFn: () => getHomeSuggestionsFn({ data: { today } }),
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
