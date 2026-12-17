import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HomeSuggestion } from "@/entities/suggestion";

import { HomeSuggestions } from "./home-suggestions";

const {
  getHomeSuggestionsFnMock,
  hideSuggestionFnMock,
  unhideSuggestionFnMock,
} = vi.hoisted(() => ({
  getHomeSuggestionsFnMock: vi.fn(),
  hideSuggestionFnMock: vi.fn(),
  unhideSuggestionFnMock: vi.fn(),
}));

vi.mock("@/features/home-suggestions/api/get-home-suggestions-fn", () => ({
  getHomeSuggestionsFn: getHomeSuggestionsFnMock,
}));
vi.mock("@/features/home-suggestions/api/hide-suggestion-fn", () => ({
  hideSuggestionFn: hideSuggestionFnMock,
}));
vi.mock("@/features/home-suggestions/api/unhide-suggestion-fn", () => ({
  unhideSuggestionFn: unhideSuggestionFnMock,
}));
vi.mock("@/features/up-next/api/add-to-up-next-fn", () => ({
  addToUpNextFn: vi.fn(),
}));
vi.mock("@/features/up-next/api/remove-from-up-next-fn", () => ({
  removeFromUpNextFn: vi.fn(),
}));
vi.mock("@/features/manage-library-entry/api/set-status-fn", () => ({
  setStatusFn: vi.fn(),
}));
vi.mock("@/features/manage-library-entry/api/undo-status-fn", () => ({
  undoStatusFn: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({
    invalidate: vi.fn(),
    subscribe: () => () => undefined,
  }),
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

function suggestion(
  libraryItemId: number,
  title: string,
  kind: HomeSuggestion["kind"] = "TASTE"
): HomeSuggestion {
  return {
    libraryItemId,
    kind,
    game: {
      slug: title.toLowerCase().replaceAll(" ", "-"),
      title,
      coverImage: null,
      timeToCreditsSeconds: 3 * 105 * 60,
    },
    reason:
      kind === "SHORT"
        ? { kind: "SHORT" }
        : { kind: "TASTE", categoryName: "Horror" },
  };
}

const hollowKnight = suggestion(1, "Hollow Knight");
const alienIsolation = suggestion(2, "Alien Isolation");
const tunic = suggestion(3, "Tunic", "SHORT");

let serverSuggestions: HomeSuggestion[] = [];

function renderSection() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <HomeSuggestions />
      <Toaster />
    </QueryClientProvider>
  );
}

const elements = {
  findSection: () => screen.findByRole("region", { name: "Something else?" }),
  querySection: () => screen.queryByRole("region", { name: "Something else?" }),
  findHeading: () => screen.findByRole("heading", { name: "Something else?" }),
  queryHeading: () => screen.queryByText("Something else?"),
  findCardTitles: async () =>
    within(await elements.findSection())
      .getAllByRole("listitem")
      .map((card) => within(card).getByRole("link").textContent),
  getNotNow: (title: string) =>
    screen.getByRole("button", { name: `Not now: ${title}` }),
  findHiddenMessage: () => screen.findByText("Hidden for 2 weeks"),
  findUndo: () => screen.findByRole("button", { name: "Undo" }),
};

const actions = {
  notNow: async (title: string) => {
    await elements.findSection();
    await userEvent.click(elements.getNotNow(title));
  },
  undo: async () => userEvent.click(await elements.findUndo()),
};

describe("HomeSuggestions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getHomeSuggestionsFnMock.mockImplementation(async () => ({
      suggestions: serverSuggestions,
    }));
    hideSuggestionFnMock.mockImplementation(
      async ({ data }: { data: { libraryItemId: number } }) => {
        serverSuggestions = serverSuggestions.filter(
          ({ libraryItemId }) => libraryItemId !== data.libraryItemId
        );
        return { ok: true };
      }
    );
  });

  describe("given suggestions", () => {
    beforeEach(() => {
      serverSuggestions = [hollowKnight, alienIsolation];
      renderSection();
    });

    it("titles the section Something else?", async () => {
      expect(await elements.findHeading()).toBeVisible();
    });

    it("lists one card per suggestion, in order", async () => {
      expect(await elements.findCardTitles()).toEqual([
        "Hollow Knight",
        "Alien Isolation",
      ]);
    });
  });

  describe("given no suggestions", () => {
    beforeEach(async () => {
      serverSuggestions = [];
      renderSection();
      await waitFor(() => expect(getHomeSuggestionsFnMock).toHaveBeenCalled());
    });

    it("renders nothing", () => {
      expect(elements.queryHeading()).toBeNull();
      expect(elements.querySection()).toBeNull();
    });
  });

  describe("given Not now is pressed on one of two suggestions", () => {
    beforeEach(async () => {
      serverSuggestions = [hollowKnight, alienIsolation];
      renderSection();
      await actions.notNow("Hollow Knight");
    });

    it("sends the card away and says it is hidden for 2 weeks", async () => {
      expect(await elements.findHiddenMessage()).toBeVisible();
      await waitFor(async () =>
        expect(await elements.findCardTitles()).toEqual(["Alien Isolation"])
      );
    });

    describe("and Undo is pressed", () => {
      beforeEach(async () => {
        unhideSuggestionFnMock.mockImplementation(async () => {
          serverSuggestions = [hollowKnight, alienIsolation];
          return { ok: true };
        });
        await elements.findHiddenMessage();
        await actions.undo();
      });

      it("brings the card back", async () => {
        await waitFor(async () =>
          expect(await elements.findCardTitles()).toEqual([
            "Hollow Knight",
            "Alien Isolation",
          ])
        );
        expect(unhideSuggestionFnMock).toHaveBeenCalledWith({
          data: { libraryItemId: 1 },
        });
      });
    });
  });

  describe("given Not now is pressed on the last lead beside a short one", () => {
    beforeEach(async () => {
      serverSuggestions = [hollowKnight, tunic];
      renderSection();
      await actions.notNow("Hollow Knight");
    });

    it("hides the whole section while the Undo message stays", async () => {
      expect(await elements.findHiddenMessage()).toBeVisible();
      await waitFor(() => expect(elements.querySection()).toBeNull());
      expect(elements.queryHeading()).toBeNull();
      expect(await elements.findHiddenMessage()).toBeVisible();
    });
  });
});
