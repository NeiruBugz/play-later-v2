import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HomeSuggestion } from "@/entities/suggestion";
import { ConflictError } from "@/shared/lib/errors";

import { SuggestionCard } from "./suggestion-card";

const { setStatusFnMock, undoStatusFnMock, addToUpNextFnMock, invalidateMock } =
  vi.hoisted(() => ({
    setStatusFnMock: vi.fn(),
    undoStatusFnMock: vi.fn(),
    addToUpNextFnMock: vi.fn(),
    invalidateMock: vi.fn(),
  }));

vi.mock("@/features/manage-library-entry/api/set-status-fn", () => ({
  setStatusFn: setStatusFnMock,
}));
vi.mock("@/features/manage-library-entry/api/undo-status-fn", () => ({
  undoStatusFn: undoStatusFnMock,
}));
vi.mock("@/features/home-suggestions/api/get-home-suggestions-fn", () => ({
  getHomeSuggestionsFn: vi.fn(),
}));
vi.mock("@/features/home-suggestions/api/hide-suggestion-fn", () => ({
  hideSuggestionFn: vi.fn(),
}));
vi.mock("@/features/home-suggestions/api/unhide-suggestion-fn", () => ({
  unhideSuggestionFn: vi.fn(),
}));
vi.mock("@/features/up-next/api/add-to-up-next-fn", () => ({
  addToUpNextFn: addToUpNextFnMock,
}));
vi.mock("@/features/up-next/api/remove-from-up-next-fn", () => ({
  removeFromUpNextFn: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ invalidate: invalidateMock }),
  Link: ({
    to,
    children,
    params,
    ...rest
  }: {
    to?: string;
    children: ReactNode;
    params?: Record<string, string>;
  }) => {
    const path = Object.entries(params ?? {}).reduce(
      (resolved, [name, value]) => resolved.replace(`$${name}`, value),
      to ?? ""
    );
    return (
      <a href={path} {...rest}>
        {children}
      </a>
    );
  },
}));
vi.mock("@/entities/session/model", () => ({
  useEveningMinutes: () => 105,
}));
vi.mock("@/shared/lib/igdb-image", () => ({
  buildCoverImageUrl: () => "https://images.igdb.com/cover.jpg",
  buildCoverImageProps: () => null,
}));

const THREE_EVENINGS_IN_SECONDS = 3 * 105 * 60;

function tasteSuggestion(
  timeToCreditsSeconds: number | null = THREE_EVENINGS_IN_SECONDS
): HomeSuggestion {
  return {
    libraryItemId: 1,
    kind: "TASTE",
    game: {
      slug: "hollow-knight",
      title: "Hollow Knight",
      coverImage: null,
      timeToCreditsSeconds,
    },
    reason: { kind: "TASTE", categoryName: "Horror" },
  };
}

function followedSuggestion(
  personName: string,
  personStatus: "PLAYING" | "DONE"
): HomeSuggestion {
  return {
    ...tasteSuggestion(),
    kind: "FOLLOWED",
    reason: { kind: "FOLLOWED", personName, personStatus },
  };
}

function shortSuggestion(timeToCreditsSeconds: number | null): HomeSuggestion {
  const base = tasteSuggestion(timeToCreditsSeconds);
  return { ...base, kind: "SHORT", reason: { kind: "SHORT" } };
}

const elements = {
  getStartPlaying: () =>
    screen.getByRole("button", { name: "Start playing Hollow Knight" }),
  getPutInUpNext: () =>
    screen.getByRole("button", { name: "Put in Up Next: Hollow Knight" }),
  queryCard: () => screen.queryByRole("link", { name: "Hollow Knight" }),
  findUndo: () => screen.findByRole("button", { name: "Undo" }),
  getSentence: (text: string) => screen.getByTitle(text),
  getSubject: (name: string) => screen.getByText(name),
  getPhrase: (text: string) => screen.getByText(text),
  getCard: () => screen.getByRole("listitem"),
  getGameLink: () => screen.getByRole("link", { name: "Hollow Knight" }),
  queryLinks: () => screen.queryAllByRole("link"),
  getReason: () => screen.getByText("You rate Horror games highly"),
  getLength: () => screen.getByText("About 3 evenings"),
  queryUnknown: () => screen.queryByText(/unknown/i),
};

const queryClient = new QueryClient();

function Tree({ suggestion }: { suggestion: HomeSuggestion | null }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ul>{suggestion ? <SuggestionCard suggestion={suggestion} /> : null}</ul>
      <Toaster />
    </QueryClientProvider>
  );
}

function renderCard(suggestion: HomeSuggestion) {
  const view = render(<Tree suggestion={suggestion} />);
  const removeCard = () => view.rerender(<Tree suggestion={null} />);
  return { removeCard };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const PLAYING_RESULT = {
  status: "PLAYING",
  upNextPosition: null,
  undo: { snapshot: {}, createdPlayId: null, closedPlayId: null },
};

const actions = {
  startPlaying: () => userEvent.click(elements.getStartPlaying()),
  putInUpNext: () => userEvent.click(elements.getPutInUpNext()),
  undo: async () => userEvent.click(await elements.findUndo()),
};

describe("SuggestionCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    invalidateMock.mockResolvedValue(undefined);
  });

  describe("given a taste suggestion with a known length", () => {
    beforeEach(() => {
      renderCard(tasteSuggestion());
    });

    it("says why the game was picked", () => {
      expect(elements.getReason()).toBeVisible();
    });

    it("tells the length in evenings", () => {
      expect(elements.getLength()).toBeVisible();
    });

    it("links the title to the game page", () => {
      expect(elements.getGameLink()).toHaveAttribute(
        "href",
        "/games/hollow-knight"
      );
    });

    it("offers one link to assistive tech, since the cover link is hidden", () => {
      expect(elements.queryLinks()).toHaveLength(1);
    });
  });

  describe("given a taste suggestion with an unknown length", () => {
    beforeEach(() => {
      renderCard(tasteSuggestion(null));
    });

    it("shows no length line", () => {
      expect(elements.getCard()).not.toHaveTextContent("evening");
    });

    it("does not say the length is unknown", () => {
      expect(elements.queryUnknown()).toBeNull();
    });
  });

  describe("given a followed person who is playing the game", () => {
    beforeEach(() => {
      renderCard(followedSuggestion("Alex", "PLAYING"));
    });

    it("reads as one sentence with a space after the name", () => {
      expect(elements.getSentence("Alex is playing this").textContent).toBe(
        "Alex is playing this"
      );
    });

    it("still tells the length in evenings", () => {
      expect(elements.getLength()).toBeVisible();
    });

    it("lets a long name shrink without cutting the phrase", () => {
      expect(elements.getSubject("Alex")).toHaveClass("min-w-0", "truncate");
      expect(elements.getPhrase("is playing this")).toHaveClass("shrink-0");
    });
  });

  describe("given a followed person who finished the game", () => {
    beforeEach(() => {
      renderCard(followedSuggestion("Alex", "DONE"));
    });

    it("says they played it", () => {
      expect(elements.getSentence("Alex played this").textContent).toBe(
        "Alex played this"
      );
    });

    it("tells nothing about how it went", () => {
      const card = elements.getCard();
      expect(card).not.toHaveTextContent("rating");
      expect(card).not.toHaveTextContent("finished");
      expect(card).not.toHaveTextContent("let go");
    });
  });

  describe("given a short suggestion of about two evenings", () => {
    beforeEach(() => {
      renderCard(shortSuggestion(3 * 60 * 60));
    });

    it("says it is a short one, in evenings", () => {
      expect(
        elements.getSentence("A short one: about 2 evenings")
      ).toBeVisible();
    });

    it("does not repeat the length on a separate line", () => {
      expect(elements.getCard()).toHaveTextContent(
        "A short one: about 2 evenings"
      );
      expect(elements.getCard()).not.toHaveTextContent("About 2 evenings");
    });
  });

  describe("given a short suggestion of one evening", () => {
    beforeEach(() => {
      renderCard(shortSuggestion(60 * 60));
    });

    it("says it is a short one, in one evening", () => {
      expect(elements.getSentence("A short one: one evening")).toBeVisible();
    });
  });

  describe("given a short suggestion with an unknown length", () => {
    beforeEach(() => {
      renderCard(shortSuggestion(null));
    });

    it("says only that it is a short one", () => {
      expect(elements.getSentence("A short one")).toBeVisible();
      expect(elements.getCard()).not.toHaveTextContent("null");
    });
  });

  describe("given Start playing is pressed", () => {
    let removeCard: () => void;

    beforeEach(async () => {
      setStatusFnMock.mockResolvedValue(PLAYING_RESULT);
      ({ removeCard } = renderCard(tasteSuggestion()));
      await actions.startPlaying();
    });

    it("moves the game to Playing and takes the card away", async () => {
      expect(setStatusFnMock).toHaveBeenCalledWith({
        data: { id: 1, to: "PLAYING" },
      });
      expect(elements.queryCard()).toBeNull();
    });

    it("offers Undo for the change", async () => {
      expect(
        await screen.findByText("Hollow Knight is now Playing")
      ).toBeVisible();
      expect(await elements.findUndo()).toBeVisible();
    });

    it("still undoes after the refreshed list dropped the card", async () => {
      undoStatusFnMock.mockResolvedValue({
        status: "WANT",
        upNextPosition: null,
        queueRestored: true,
      });
      await screen.findByText("Hollow Knight is now Playing");
      removeCard();
      await actions.undo();
      await waitFor(() =>
        expect(undoStatusFnMock).toHaveBeenCalledWith({
          data: { id: 1, undo: PLAYING_RESULT.undo },
        })
      );
    });
  });

  describe("given Put in Up Next is pressed and there is room", () => {
    beforeEach(async () => {
      addToUpNextFnMock.mockResolvedValue({ position: 2 });
      renderCard(tasteSuggestion());
      await actions.putInUpNext();
    });

    it("queues the game and takes the card away", async () => {
      expect(
        await screen.findByText("Hollow Knight is in Up Next")
      ).toBeVisible();
      expect(addToUpNextFnMock).toHaveBeenCalledWith({ data: { id: 1 } });
      expect(elements.queryCard()).toBeNull();
    });
  });

  describe("given Put in Up Next is pressed and Up Next is full", () => {
    beforeEach(async () => {
      addToUpNextFnMock.mockRejectedValue(
        new ConflictError("raw", { code: "UP_NEXT_FULL" })
      );
      renderCard(tasteSuggestion());
      await actions.putInUpNext();
    });

    it("explains that Up Next is full", async () => {
      expect(
        await screen.findByText(
          "Up Next holds 5 games. Remove one to add this."
        )
      ).toBeVisible();
    });

    it("keeps the card", async () => {
      await screen.findByText("Up Next holds 5 games. Remove one to add this.");
      expect(elements.getStartPlaying()).toBeEnabled();
      expect(elements.getPutInUpNext()).toBeEnabled();
    });
  });

  describe("given Put in Up Next is still saving", () => {
    beforeEach(async () => {
      addToUpNextFnMock.mockReturnValue(deferred<unknown>().promise);
      renderCard(tasteSuggestion());
      await actions.putInUpNext();
    });

    it("disables both buttons", () => {
      expect(elements.getStartPlaying()).toBeDisabled();
      expect(elements.getPutInUpNext()).toBeDisabled();
    });
  });
});
