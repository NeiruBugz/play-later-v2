import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { HomeSuggestion } from "@/entities/suggestion";

import { getHomeSuggestionsFn } from "../api/get-home-suggestions-fn";
import { HOME_SUGGESTIONS_QUERY_KEY } from "./home-suggestions-query";
import { useHomeSuggestions } from "./use-home-suggestions";

type RouterEventListener = (event: { hrefChanged: boolean }) => void;

const router = vi.hoisted(() => ({
  listeners: new Set<(event: { hrefChanged: boolean }) => void>(),
  subscribe: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useRouter: () => router,
}));

vi.mock("../api/get-home-suggestions-fn", () => ({
  getHomeSuggestionsFn: vi.fn(),
}));

const fetchSuggestionsMock = getHomeSuggestionsFn as unknown as ReturnType<
  typeof vi.fn
>;

const DEVICE_DAY_INSTANT = new Date(2026, 10, 12, 12, 0);
const DEVICE_DAY = "2026-11-12";

const horrorSuggestion: HomeSuggestion = {
  libraryItemId: 1,
  kind: "TASTE",
  game: {
    slug: "hollow-knight",
    title: "Hollow Knight",
    coverImage: null,
    timeToCreditsSeconds: 90_000,
  },
  reason: { kind: "TASTE", categoryName: "Horror" },
};

const otherSuggestion: HomeSuggestion = {
  ...horrorSuggestion,
  libraryItemId: 2,
  game: { ...horrorSuggestion.game, slug: "celeste", title: "Celeste" },
};

const shortSuggestion: HomeSuggestion = {
  ...horrorSuggestion,
  libraryItemId: 3,
  kind: "SHORT",
  game: { ...horrorSuggestion.game, slug: "tunic", title: "Tunic" },
  reason: { kind: "SHORT" },
};

const actions = {
  startTheApp: () =>
    new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  openHome: (queryClient: QueryClient = actions.startTheApp()) => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    return renderHook(() => useHomeSuggestions(), { wrapper });
  },
  routerResolvesANavigation: async () => {
    await act(async () => {
      for (const listener of router.listeners) listener({ hrefChanged: true });
    });
  },
  routerResolvesAnInvalidation: async () => {
    await act(async () => {
      for (const listener of router.listeners) listener({ hrefChanged: false });
    });
  },
};

describe(useHomeSuggestions, () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(DEVICE_DAY_INSTANT);
    router.listeners.clear();
    router.subscribe.mockReset();
    router.subscribe.mockImplementation(
      (_event: string, listener: RouterEventListener) => {
        router.listeners.add(listener);
        return () => router.listeners.delete(listener);
      }
    );
    fetchSuggestionsMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("given the suggestions are still loading", () => {
    it("returns no suggestions", () => {
      fetchSuggestionsMock.mockReturnValue(new Promise(() => undefined));

      const hook = actions.openHome();

      expect(hook.result.current).toEqual([]);
    });
  });

  describe("given the server resolves one suggestion", () => {
    it("returns it and asked for the device day", async () => {
      fetchSuggestionsMock.mockResolvedValue({
        suggestions: [horrorSuggestion],
      });

      const hook = actions.openHome();

      await waitFor(() =>
        expect(hook.result.current).toEqual([horrorSuggestion])
      );
      expect(fetchSuggestionsMock).toHaveBeenCalledWith({
        data: { today: DEVICE_DAY },
      });
    });

    it("asks once more, not twice, when Home is reopened and the router resolves during that request", async () => {
      const queryClient = actions.startTheApp();
      fetchSuggestionsMock.mockResolvedValueOnce({
        suggestions: [horrorSuggestion],
      });
      const firstVisit = actions.openHome(queryClient);
      await waitFor(() =>
        expect(firstVisit.result.current).toEqual([horrorSuggestion])
      );
      firstVisit.unmount();
      let finishRequest: (value: unknown) => void = () => undefined;
      fetchSuggestionsMock.mockReturnValueOnce(
        new Promise((resolve) => {
          finishRequest = resolve;
        })
      );

      actions.openHome(queryClient);
      await actions.routerResolvesANavigation();
      await act(async () => {
        finishRequest({ suggestions: [otherSuggestion] });
      });

      expect(fetchSuggestionsMock).toHaveBeenCalledTimes(2);
    });
  });

  describe("given Home is showing a suggestion and the router resolves a navigation", () => {
    it("fetches again and shows the replacement", async () => {
      fetchSuggestionsMock
        .mockResolvedValueOnce({ suggestions: [horrorSuggestion] })
        .mockResolvedValueOnce({ suggestions: [otherSuggestion] });
      const hook = actions.openHome();
      await waitFor(() =>
        expect(hook.result.current).toEqual([horrorSuggestion])
      );

      await actions.routerResolvesAnInvalidation();

      await waitFor(() =>
        expect(hook.result.current).toEqual([otherSuggestion])
      );
      expect(fetchSuggestionsMock).toHaveBeenCalledTimes(2);
    });
  });

  describe("given a refetch is in flight when the router resolves an invalidation", () => {
    it("shows the newer answer, not the one the in-flight request returns later", async () => {
      const queryClient = actions.startTheApp();
      fetchSuggestionsMock.mockResolvedValueOnce({
        suggestions: [horrorSuggestion],
      });
      const hook = actions.openHome(queryClient);
      await waitFor(() =>
        expect(hook.result.current).toEqual([horrorSuggestion])
      );
      let finishOldRequest: (value: unknown) => void = () => undefined;
      fetchSuggestionsMock.mockReturnValueOnce(
        new Promise((resolve) => {
          finishOldRequest = resolve;
        })
      );
      fetchSuggestionsMock.mockResolvedValueOnce({
        suggestions: [otherSuggestion],
      });
      await act(async () => {
        void queryClient.refetchQueries({
          queryKey: HOME_SUGGESTIONS_QUERY_KEY,
        });
      });

      await actions.routerResolvesAnInvalidation();
      await act(async () => {
        finishOldRequest({ suggestions: [horrorSuggestion] });
      });

      await waitFor(() =>
        expect(hook.result.current).toEqual([otherSuggestion])
      );
      expect(fetchSuggestionsMock).toHaveBeenCalledTimes(3);
    });
  });

  describe("given the router resolves a real navigation after the data settled", () => {
    it("does not fetch again", async () => {
      fetchSuggestionsMock.mockResolvedValue({
        suggestions: [horrorSuggestion],
      });
      const hook = actions.openHome();
      await waitFor(() =>
        expect(hook.result.current).toEqual([horrorSuggestion])
      );

      await actions.routerResolvesANavigation();

      expect(fetchSuggestionsMock).toHaveBeenCalledTimes(1);
    });
  });

  describe("given only a short suggestion comes back", () => {
    it("returns no suggestions", async () => {
      fetchSuggestionsMock.mockResolvedValue({
        suggestions: [shortSuggestion],
      });

      const hook = actions.openHome();

      await waitFor(() => expect(fetchSuggestionsMock).toHaveBeenCalled());
      await act(async () => undefined);
      expect(hook.result.current).toEqual([]);
    });
  });

  describe("given a lead and a short suggestion", () => {
    it("returns both in order", async () => {
      fetchSuggestionsMock.mockResolvedValue({
        suggestions: [horrorSuggestion, shortSuggestion],
      });

      const hook = actions.openHome();

      await waitFor(() =>
        expect(hook.result.current).toEqual([horrorSuggestion, shortSuggestion])
      );
    });
  });

  describe("given the last lead is removed from the cache while a short one stays", () => {
    it("returns no suggestions", async () => {
      const queryClient = actions.startTheApp();
      fetchSuggestionsMock.mockResolvedValue({
        suggestions: [horrorSuggestion, shortSuggestion],
      });
      const hook = actions.openHome(queryClient);
      await waitFor(() => expect(hook.result.current).toHaveLength(2));

      await act(async () => {
        queryClient.setQueriesData(
          { queryKey: HOME_SUGGESTIONS_QUERY_KEY },
          { suggestions: [shortSuggestion] }
        );
      });

      await waitFor(() => expect(hook.result.current).toEqual([]));
    });
  });

  describe("given the request fails", () => {
    it("returns no suggestions", async () => {
      fetchSuggestionsMock.mockRejectedValue(new Error("boom"));

      const hook = actions.openHome();

      await waitFor(() => expect(fetchSuggestionsMock).toHaveBeenCalled());
      expect(hook.result.current).toEqual([]);
    });
  });

  describe("given Home is closed", () => {
    it("stops listening to the router", () => {
      fetchSuggestionsMock.mockReturnValue(new Promise(() => undefined));
      const hook = actions.openHome();
      expect(router.listeners.size).toBe(1);

      hook.unmount();

      expect(router.listeners.size).toBe(0);
    });
  });
});
