import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useSyncExternalStore } from "react";

import type { HomeSuggestion } from "@/entities/suggestion";
import { useDeviceToday } from "@/shared/lib/hooks/use-device-today";

import {
  HOME_SUGGESTIONS_QUERY_KEY,
  homeSuggestionsQueryOptions,
} from "./home-suggestions-query";

const NO_SUGGESTIONS: HomeSuggestion[] = [];

function withoutALoneShortOne({
  suggestions,
}: {
  suggestions: HomeSuggestion[];
}): HomeSuggestion[] {
  const carriesTheSection = suggestions.some(({ kind }) => kind !== "SHORT");
  return carriesTheSection ? suggestions : NO_SUGGESTIONS;
}

const subscribeNever = () => () => undefined;

function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false
  );
}

/**
 * `router.invalidate()` (Start playing, Put in Up Next, their Undos) resolves
 * without changing the href. A real navigation to Home changes it, and
 * `refetchOnMount: "always"` already covers that one, so it is skipped here.
 */
function useRefetchWhenTheRouterResolves(): void {
  const router = useRouter();
  const queryClient = useQueryClient();

  useEffect(
    () =>
      router.subscribe("onResolved", ({ hrefChanged }) => {
        if (hrefChanged) return;
        void queryClient.invalidateQueries({
          queryKey: HOME_SUGGESTIONS_QUERY_KEY,
        });
      }),
    [router, queryClient]
  );
}

/**
 * Today's suggestions for Home, or `[]` while loading, on any error, and when
 * only a short one is left (it never shows without a taste or followed lead,
 * including right after the last lead is hidden optimistically).
 * Waits for hydration so the server's UTC day is never sent as the device day.
 */
export function useHomeSuggestions(): HomeSuggestion[] {
  const today = useDeviceToday();
  const hydrated = useHydrated();
  useRefetchWhenTheRouterResolves();

  const { data } = useQuery({
    ...homeSuggestionsQueryOptions(today),
    enabled: hydrated,
    select: withoutALoneShortOne,
  });

  return data ?? NO_SUGGESTIONS;
}
