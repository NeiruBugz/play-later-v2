import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { HomeSuggestion } from "@/entities/suggestion";
import { NotFoundError } from "@/shared/lib/errors";
import { showUndoToast } from "@/shared/ui/undo-toast";

import { getHomeSuggestionsFn } from "../api/get-home-suggestions-fn";
import { hideSuggestionFn } from "../api/hide-suggestion-fn";
import { unhideSuggestionFn } from "../api/unhide-suggestion-fn";
import { HOME_SUGGESTIONS_QUERY_KEY } from "./home-suggestions-query";
import { useHideSuggestion } from "./use-hide-suggestion";
import { useHomeSuggestions } from "./use-home-suggestions";

vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ subscribe: () => () => undefined }),
}));

vi.mock("../api/get-home-suggestions-fn", () => ({
  getHomeSuggestionsFn: vi.fn(),
}));
vi.mock("../api/hide-suggestion-fn", () => ({ hideSuggestionFn: vi.fn() }));
vi.mock("../api/unhide-suggestion-fn", () => ({
  unhideSuggestionFn: vi.fn(),
}));
vi.mock("@/shared/ui/undo-toast", () => ({ showUndoToast: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const fetchSuggestions = vi.mocked(
  getHomeSuggestionsFn
) as unknown as ReturnType<typeof vi.fn>;
const hideOnServer = vi.mocked(hideSuggestionFn) as unknown as ReturnType<
  typeof vi.fn
>;
const unhideOnServer = vi.mocked(unhideSuggestionFn) as unknown as ReturnType<
  typeof vi.fn
>;
const showToastWithUndo = vi.mocked(showUndoToast);
const showErrorToast = vi.mocked(toast.error);

const DEVICE_DAY_INSTANT = new Date(2026, 10, 12, 12, 0);
const DEVICE_DAY = "2026-11-12";

function suggestion(
  libraryItemId: number,
  title: string,
  kind: HomeSuggestion["kind"] = "TASTE"
): HomeSuggestion {
  return {
    libraryItemId,
    kind,
    game: {
      slug: title.toLowerCase(),
      title,
      coverImage: null,
      timeToCreditsSeconds: null,
    },
    reason:
      kind === "SHORT"
        ? { kind: "SHORT" }
        : { kind: "TASTE", categoryName: "Horror" },
  };
}

const signalis = suggestion(1, "Signalis");
const amnesia = suggestion(2, "Amnesia");
const celeste = suggestion(3, "Celeste");
const tunic = suggestion(4, "Tunic", "SHORT");

const deferred = () => {
  let resolve: (value: unknown) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

let queryClient: QueryClient;

const withTheApp = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

const renderHome = () =>
  renderHook(() => useHomeSuggestions(), { wrapper: withTheApp });
const renderCard = () =>
  renderHook(() => useHideSuggestion(), { wrapper: withTheApp });

type Home = ReturnType<typeof renderHome>;
type Card = ReturnType<typeof renderCard>;

const actions = {
  openHome: renderHome,
  openACard: renderCard,
  showHomeWith: async (...suggestions: HomeSuggestion[]): Promise<Home> => {
    fetchSuggestions.mockResolvedValueOnce({ suggestions });
    const home = actions.openHome();
    await waitFor(() => expect(home.result.current).toEqual(suggestions));
    return home;
  },
  pressNotNow: async (card: Card, libraryItemId: number) => {
    await act(async () => {
      void card.result.current.hide(libraryItemId);
    });
  },
  pressNotNowAndWaitForItToSettle: async (
    card: Card,
    libraryItemId: number
  ) => {
    await act(async () => {
      await card.result.current.hide(libraryItemId);
    });
  },
  pressUndoOnTheToast: async () => {
    const { onUndo } = showToastWithUndo.mock.calls[0]![0];
    await act(async () => {
      onUndo();
    });
  },
};

describe(useHideSuggestion, () => {
  const unhandledRejections: unknown[] = [];
  const recordUnhandledRejection = (reason: unknown) => {
    unhandledRejections.push(reason);
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(DEVICE_DAY_INSTANT);
    unhandledRejections.length = 0;
    process.on("unhandledRejection", recordUnhandledRejection);
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    fetchSuggestions.mockReset();
    hideOnServer.mockReset();
    unhideOnServer.mockReset();
    showToastWithUndo.mockReset();
    showErrorToast.mockReset();
  });

  afterEach(() => {
    process.off("unhandledRejection", recordUnhandledRejection);
    vi.useRealTimers();
    queryClient.clear();
  });

  describe("given Not now is pressed and the server has not answered yet", () => {
    let serverAnswer: ReturnType<typeof deferred>;
    let home: Home;

    beforeEach(async () => {
      home = await actions.showHomeWith(signalis, amnesia);
      serverAnswer = deferred();
      hideOnServer.mockReturnValue(serverAnswer.promise);
      fetchSuggestions.mockResolvedValue({ suggestions: [amnesia, celeste] });
      await actions.pressNotNow(actions.openACard(), signalis.libraryItemId);
    });

    it("asks the server to hide that game for the device day", () => {
      expect(hideOnServer).toHaveBeenCalledWith({
        data: { libraryItemId: 1, today: DEVICE_DAY },
      });
    });

    it("takes the card off Home straight away", async () => {
      await waitFor(() => expect(home.result.current).toEqual([amnesia]));
    });

    it("shows no Undo toast yet", () => {
      expect(showToastWithUndo).not.toHaveBeenCalled();
    });
  });

  describe("given the server acknowledges the hide", () => {
    let home: Home;
    let card: Card;

    beforeEach(async () => {
      home = await actions.showHomeWith(signalis, amnesia);
      hideOnServer.mockResolvedValue({ ok: true });
      fetchSuggestions.mockResolvedValue({ suggestions: [amnesia, celeste] });
      card = actions.openACard();
      await actions.pressNotNowAndWaitForItToSettle(
        card,
        signalis.libraryItemId
      );
    });

    it("offers Undo with the two-week message", () => {
      expect(showToastWithUndo).toHaveBeenCalledWith(
        expect.objectContaining({ message: "Hidden for 2 weeks" })
      );
    });

    it("brings in the replacement the server chose", async () => {
      await waitFor(() =>
        expect(home.result.current).toEqual([amnesia, celeste])
      );
    });

    it("is no longer pending", () => {
      expect(card.result.current.isPending).toBe(false);
    });
  });

  describe("given the card unmounts as soon as Not now is pressed", () => {
    it("still offers Undo and refetches the replacement", async () => {
      const home = await actions.showHomeWith(signalis, amnesia);
      const serverAnswer = deferred();
      hideOnServer.mockReturnValue(serverAnswer.promise);
      fetchSuggestions.mockResolvedValue({ suggestions: [amnesia, celeste] });
      const card = actions.openACard();
      await actions.pressNotNow(card, signalis.libraryItemId);

      card.unmount();
      await act(async () => {
        serverAnswer.resolve({ ok: true });
      });

      expect(showToastWithUndo).toHaveBeenCalledTimes(1);
      await waitFor(() =>
        expect(home.result.current).toEqual([amnesia, celeste])
      );
    });
  });

  describe("given the last lead is hidden while a short one is shown", () => {
    it("takes the whole section off Home at once", async () => {
      const home = await actions.showHomeWith(signalis, tunic);
      hideOnServer.mockReturnValue(deferred().promise);

      await actions.pressNotNow(actions.openACard(), signalis.libraryItemId);

      await waitFor(() => expect(home.result.current).toEqual([]));
    });
  });

  describe("given a refetch is in flight when Not now is pressed", () => {
    it("does not bring the hidden card back when that refetch lands", async () => {
      const home = await actions.showHomeWith(signalis, amnesia);
      const oldRefetch = deferred();
      fetchSuggestions.mockReturnValueOnce(oldRefetch.promise);
      await act(async () => {
        void queryClient.refetchQueries({
          queryKey: HOME_SUGGESTIONS_QUERY_KEY,
        });
      });
      hideOnServer.mockReturnValue(deferred().promise);

      await actions.pressNotNow(actions.openACard(), signalis.libraryItemId);
      await act(async () => {
        oldRefetch.resolve({ suggestions: [signalis, amnesia] });
        await new Promise((resolve) => setTimeout(resolve, 10));
      });

      expect(home.result.current).toEqual([amnesia]);
    });
  });

  describe("given the server fails to hide it", () => {
    let home: Home;

    beforeEach(async () => {
      home = await actions.showHomeWith(signalis, amnesia);
      hideOnServer.mockRejectedValue(new NotFoundError("gone"));
      fetchSuggestions.mockResolvedValue({ suggestions: [signalis, amnesia] });
      await actions.pressNotNowAndWaitForItToSettle(
        actions.openACard(),
        signalis.libraryItemId
      );
    });

    it("puts the card back", async () => {
      await waitFor(() =>
        expect(home.result.current).toEqual([signalis, amnesia])
      );
    });

    it("shows an error and no Undo toast", () => {
      expect(showErrorToast).toHaveBeenCalledWith(
        "That game isn't in your library anymore."
      );
      expect(showToastWithUndo).not.toHaveBeenCalled();
    });
  });

  describe("given the server fails and the refetch has not landed", () => {
    it("restores the card without dropping another item", async () => {
      const home = await actions.showHomeWith(signalis, amnesia);
      hideOnServer.mockRejectedValue(new Error("offline"));
      fetchSuggestions.mockReturnValue(new Promise(() => undefined));

      await actions.pressNotNow(actions.openACard(), signalis.libraryItemId);

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
      expect(home.result.current).toEqual([signalis, amnesia]);
    });
  });

  describe("given Undo is pressed on the toast", () => {
    beforeEach(async () => {
      await actions.showHomeWith(signalis, amnesia);
      hideOnServer.mockResolvedValue({ ok: true });
      unhideOnServer.mockResolvedValue({ ok: true });
      fetchSuggestions.mockResolvedValue({ suggestions: [amnesia, celeste] });
      const card = actions.openACard();
      await actions.pressNotNowAndWaitForItToSettle(
        card,
        signalis.libraryItemId
      );
      card.unmount();
      fetchSuggestions.mockClear();
      fetchSuggestions.mockResolvedValue({ suggestions: [signalis, amnesia] });
      await actions.pressUndoOnTheToast();
    });

    it("asks the server to unhide that game", () => {
      expect(unhideOnServer).toHaveBeenCalledWith({
        data: { libraryItemId: 1 },
      });
    });

    it("refetches the suggestions", () => {
      expect(fetchSuggestions).toHaveBeenCalledTimes(1);
    });
  });

  describe("given Undo is pressed and the unhide fails", () => {
    it("shows an error, refetches and leaves no unhandled rejection", async () => {
      await actions.showHomeWith(signalis, amnesia);
      hideOnServer.mockResolvedValue({ ok: true });
      unhideOnServer.mockRejectedValue(new NotFoundError("gone"));
      fetchSuggestions.mockResolvedValue({ suggestions: [amnesia, celeste] });
      await actions.pressNotNowAndWaitForItToSettle(
        actions.openACard(),
        signalis.libraryItemId
      );
      fetchSuggestions.mockClear();

      await actions.pressUndoOnTheToast();
      await new Promise((resolve) => setTimeout(resolve, 10));

      expect(showErrorToast).toHaveBeenCalledWith(
        "That game isn't in your library anymore."
      );
      expect(fetchSuggestions).toHaveBeenCalledTimes(1);
      expect(unhandledRejections).toEqual([]);
    });
  });
});
