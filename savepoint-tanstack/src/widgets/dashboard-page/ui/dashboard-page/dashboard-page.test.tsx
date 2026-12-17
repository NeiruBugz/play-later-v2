import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { HomeSuggestion } from "@/entities/suggestion";
import type { YearReviewHomeEntry } from "@/entities/year-review";
import type { DashboardPageData } from "@/features/dashboard";

import { buildLibraryItemWithGame } from "../../../../../test/factories/builders.ts";
import { DashboardPage } from "./dashboard-page";

type Playing = DashboardPageData["playing"][number];
type Queued = DashboardPageData["upNextQueue"][number];
type ComingSoonCandidate = DashboardPageData["comingSoonCandidates"][number];

const {
  navigateMock,
  invalidateMock,
  setStatusFnMock,
  isDesktop,
  homeSuggestions,
} = vi.hoisted(() => ({
  navigateMock: vi.fn(),
  invalidateMock: vi.fn(),
  setStatusFnMock: vi.fn(),
  isDesktop: { current: false },
  homeSuggestions: { current: [] as HomeSuggestion[] },
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigateMock,
  useRouter: () => ({ invalidate: invalidateMock }),
  Link: ({
    to,
    children,
    search,
    params,
    preload,
    ...rest
  }: {
    to?: string;
    children: ReactNode;
    search?: Record<string, string>;
    params?: Record<string, string>;
    preload?: false;
  }) => {
    const query = search ? `?${new URLSearchParams(search).toString()}` : "";
    const path = Object.entries(params ?? {}).reduce(
      (resolved, [name, value]) => resolved.replace(`$${name}`, value),
      to ?? ""
    );
    return (
      <a href={`${path}${query}`} data-preload={String(preload)} {...rest}>
        {children}
      </a>
    );
  },
}));
vi.mock("@/shared/lib/use-media-query", () => ({
  useIsDesktop: () => isDesktop.current,
  useMediaQuery: () => isDesktop.current,
}));
vi.mock("@/features/manage-library-entry/api/set-status-fn", () => ({
  setStatusFn: setStatusFnMock,
}));
vi.mock("@/features/manage-library-entry/api/undo-status-fn", () => ({
  undoStatusFn: vi.fn(),
}));
vi.mock("@/entities/session/model", () => ({
  useEveningMinutes: () => 105,
}));
vi.mock("@/features/up-next/api/add-to-up-next-fn", () => ({
  addToUpNextFn: vi.fn(),
}));
vi.mock("@/features/up-next/api/remove-from-up-next-fn", () => ({
  removeFromUpNextFn: vi.fn(),
}));
vi.mock("@/features/home-suggestions", () => ({
  useHomeSuggestions: () => homeSuggestions.current,
  useHideSuggestion: () => ({ hide: vi.fn(), isPending: false }),
}));
vi.mock("@/features/command-palette", () => ({
  openCommandPalette: vi.fn(),
}));
vi.mock("@/shared/lib/user-facing-error", () => ({
  SAVE_FAILED_MESSAGE: "Couldn't save. Try again.",
  getUserFacingErrorMessage: () => "Couldn't save. Try again.",
}));
vi.mock("@/shared/lib/igdb-image", () => ({
  buildCoverImageUrl: () => "https://images.igdb.com/cover.jpg",
  buildCoverImageProps: () => ({
    src: "https://images.igdb.com/cover.jpg",
    srcSet: undefined,
  }),
}));

function playing(
  id: number,
  title: string,
  tint: { coverHue: number; coverChroma: number } | null = null
): Playing {
  return {
    ...buildLibraryItemWithGame(
      { id, status: "PLAYING", platform: "PC" },
      { id: `game-${id}`, title, slug: title.toLowerCase(), ...tint }
    ),
    lastSessionAt: null,
    becamePlayingAt: new Date(2026, 5, 1),
  };
}

function queued(position: number, title: string): Queued {
  return buildLibraryItemWithGame(
    { id: 100 + position, status: "WANT", upNextPosition: position },
    { id: `game-q${position}`, title, slug: title.toLowerCase() }
  );
}

let nextComingSoonItemId = 1;

function comingSoonGame(title: string, day: string): ComingSoonCandidate {
  return {
    id: nextComingSoonItemId++,
    game: {
      slug: title.toLowerCase().replaceAll(" ", "-"),
      title,
      coverImage: null,
      releaseDate: new Date(`${day}T00:00:00Z`),
      releaseDatePrecision: "DAY",
    },
  };
}

function makeData(
  overrides: Partial<DashboardPageData> = {}
): DashboardPageData {
  return {
    playing: [],
    upNextQueue: [],
    upNextTotal: 0,
    counts: { WANT: 0, PLAYING: 0, DONE: 0 },
    comingSoonCandidates: [],
    ...overrides,
  } as DashboardPageData;
}

const tasteSuggestion: HomeSuggestion = {
  libraryItemId: 1,
  kind: "TASTE",
  game: {
    slug: "alien-isolation",
    title: "Alien Isolation",
    coverImage: null,
    timeToCreditsSeconds: 3 * 105 * 60,
  },
  reason: { kind: "TASTE", categoryName: "Horror" },
};

const QUEUE_EMPTY_COPY = "Nothing queued yet — put up to 5 games in Up Next.";

const threePlayingAndQueue = makeData({
  playing: [playing(1, "Hades"), playing(2, "Celeste"), playing(3, "Tunic")],
  upNextQueue: [queued(1, "Disco"), queued(2, "Inside")],
  upNextTotal: 2,
  counts: { WANT: 6, PLAYING: 3, DONE: 4 },
});

const TINT_SELECTOR = "[data-tint], [style*='--tint']";

const elements = {
  queryHomeTitle: () => screen.queryByRole("heading", { level: 1 }),
  getHomeTitle: () => screen.getByRole("heading", { level: 1 }),
  queryAddGame: () => screen.queryByRole("button", { name: "Add game" }),
  getAddGame: () => screen.getByRole("button", { name: "Add game" }),
  getQuestion: (text: string) => screen.getByRole("heading", { name: text }),
  getUpNext: () => screen.getByRole("region", { name: "Up Next" }),
  getAlsoPlaying: () => screen.getByRole("region", { name: "Also playing" }),
  queryAlsoPlaying: () =>
    screen.queryByRole("region", { name: "Also playing" }),
  getComingSoon: () => screen.getByRole("region", { name: "Coming soon" }),
  queryComingSoon: () => screen.queryByRole("region", { name: "Coming soon" }),
  getSuggestions: () => screen.getByRole("region", { name: "Something else?" }),
  getHeadingsAbout: (title: string) =>
    screen
      .queryAllByRole("heading")
      .filter((heading) => heading.textContent?.includes(title)),
  getCounts: () => screen.getByTestId("dashboard-counts-line"),
  // eslint-disable-next-line testing-library/no-node-access -- CoverTint exposes only data-tint and the --tint custom properties
  queryTintIn: (root: HTMLElement) => root.querySelector(TINT_SELECTOR),
  // eslint-disable-next-line testing-library/no-node-access -- CoverTint exposes only data-tint
  getTintedSurfaces: () => document.querySelectorAll("[data-tint='on']"),
  getEmptyStates: () => screen.queryAllByRole("status"),
  getYearReviewHeading: () =>
    screen.getByRole("heading", { name: "Your 2026 in review" }),
  getYearReviewLink: () =>
    screen.getByRole("link", { name: "Your 2026 in review" }),
  getOpenButton: () => screen.getByRole("link", { name: "Open" }),
  queryOpenButton: () => screen.queryByRole("link", { name: "Open" }),
  queryYearReview: () => screen.queryByText("Your 2026 in review"),
};

const unopenedYearReview: YearReviewHomeEntry = {
  year: 2026,
  handle: "ada",
  opened: false,
  tint: { hue: 140, chroma: 0.04 },
};

function sortedByPagePosition(nodes: Element[]) {
  return [...nodes].sort((a, b) =>
    a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
  );
}

function renderPage(
  data: DashboardPageData,
  yearReview?: YearReviewHomeEntry | null
) {
  const view = render(
    <>
      <DashboardPage data={data} yearReview={yearReview} />
      <Toaster />
    </>
  );
  const reload = (next: DashboardPageData) =>
    view.rerender(
      <>
        <DashboardPage data={next} yearReview={yearReview} />
        <Toaster />
      </>
    );
  return { ...view, reload };
}

describe("DashboardPage", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    invalidateMock.mockReset();
    setStatusFnMock.mockReset();
    isDesktop.current = false;
    homeSuggestions.current = [];
  });

  describe("given the phone layout", () => {
    beforeEach(() => {
      isDesktop.current = false;
      renderPage(threePlayingAndQueue);
    });

    it("has no Home title, so the question panel comes first", () => {
      expect(elements.queryHomeTitle()).toBeNull();
      expect(elements.getQuestion("Continue Hades?")).toBeVisible();
    });

    it("has no Add game button", () => {
      expect(elements.queryAddGame()).toBeNull();
    });
  });

  describe("given the desktop layout", () => {
    beforeEach(() => {
      isDesktop.current = true;
      renderPage(threePlayingAndQueue);
    });

    it("titles the screen Home", () => {
      expect(elements.getHomeTitle()).toHaveTextContent("Home");
    });

    it("offers Add game as an outline button", () => {
      expect(elements.getAddGame()).toHaveClass("border-border");
      expect(elements.getAddGame()).not.toHaveClass("bg-primary");
    });

    it("opens the add search from Add game", async () => {
      await userEvent.click(elements.getAddGame());
      const { search } = navigateMock.mock.calls[0][0];
      expect(search({})).toEqual({ action: "add-game", game: undefined });
    });
  });

  describe("given three Playing games and a queue", () => {
    beforeEach(() => {
      renderPage(threePlayingAndQueue);
    });

    it("stacks the question panel, the shelf, Also playing, then the counts", () => {
      const inPageOrder = [
        elements.getQuestion("Continue Hades?"),
        elements.getUpNext(),
        elements.getAlsoPlaying(),
        elements.getCounts(),
      ];
      const sortedByPosition = [...inPageOrder].sort((a, b) =>
        a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
      );
      expect(sortedByPosition).toEqual(inPageOrder);
    });

    it("lists the Playing games after the first under Also playing", () => {
      const rows = within(elements.getAlsoPlaying()).getAllByRole("listitem");
      expect(
        rows.map((row) => within(row).getByRole("link").textContent)
      ).toEqual(["Celeste", "Tunic"]);
    });

    it("tells the status counts once, in one line", () => {
      expect(elements.getCounts()).toHaveTextContent(
        "13 games · 6 want · 3 playing · 4 done"
      );
    });

    it("shows no empty state", () => {
      expect(elements.getEmptyStates()).toHaveLength(0);
    });

    it("keeps Also playing the same after Not tonight", async () => {
      await userEvent.click(
        screen.getByRole("button", { name: "Not tonight" })
      );
      expect(elements.getQuestion("Continue Celeste?")).toBeVisible();
      const rows = within(elements.getAlsoPlaying()).getAllByRole("listitem");
      expect(rows).toHaveLength(2);
      expect(within(rows[0]).getByRole("link")).toHaveTextContent("Celeste");
    });
  });

  describe("given one Playing game and a queued game", () => {
    it("shows no Also playing section", () => {
      renderPage(
        makeData({
          playing: [playing(1, "Hades")],
          upNextQueue: [queued(1, "Disco")],
          counts: { WANT: 1, PLAYING: 1, DONE: 0 },
        })
      );
      expect(elements.queryAlsoPlaying()).toBeNull();
    });

    describe("when the user skips to the queued game and taps Start playing", () => {
      it("lists the earlier Playing game under Also playing", async () => {
        const hades = playing(1, "Hades");
        const disco = playing(2, "Disco");
        const { reload } = renderPage(
          makeData({
            playing: [hades],
            upNextQueue: [queued(2, "Disco")],
            counts: { WANT: 1, PLAYING: 1, DONE: 0 },
          })
        );
        setStatusFnMock.mockResolvedValue({
          status: "PLAYING",
          upNextPosition: null,
          undo: { snapshot: {}, createdPlayId: null, closedPlayId: null },
        });
        invalidateMock.mockImplementationOnce(async () =>
          reload(
            makeData({
              playing: [disco, hades],
              counts: { WANT: 0, PLAYING: 2, DONE: 0 },
            })
          )
        );

        await userEvent.click(
          screen.getByRole("button", { name: "Not tonight" })
        );
        await userEvent.click(
          screen.getByRole("button", { name: "Start playing" })
        );

        await waitFor(() =>
          expect(
            within(elements.getAlsoPlaying()).getByText("Hades")
          ).toBeVisible()
        );
      });
    });
  });

  describe("given nothing is Playing and the queue has games", () => {
    beforeEach(() => {
      renderPage(
        makeData({
          upNextQueue: [queued(1, "Disco")],
          upNextTotal: 1,
          counts: { WANT: 1, PLAYING: 0, DONE: 0 },
        })
      );
    });

    it("shows Nothing playing right now with Pick from Up Next", () => {
      expect(elements.getEmptyStates()).toHaveLength(1);
      expect(screen.getByText("Nothing playing right now")).toBeVisible();
      expect(
        screen.getByRole("link", { name: "Pick from Up Next" })
      ).toHaveAttribute("href", "/library?status=UP_NEXT");
    });

    it("shows no Also playing section", () => {
      expect(elements.queryAlsoPlaying()).toBeNull();
    });
  });

  describe("given an empty library", () => {
    beforeEach(() => {
      renderPage(makeData());
    });

    it("shows Nothing playing right now with Add a game", async () => {
      expect(screen.getByText("Nothing playing right now")).toBeVisible();
      await userEvent.click(screen.getByRole("button", { name: "Add a game" }));
      const { search } = navigateMock.mock.calls[0][0];
      expect(search({})).toEqual({ action: "add-game", game: undefined });
    });

    it("explains the empty queue once, inside the Up Next section", () => {
      expect(screen.getAllByText(QUEUE_EMPTY_COPY)).toHaveLength(1);
      expect(
        within(elements.getUpNext()).getByText(QUEUE_EMPTY_COPY)
      ).toBeVisible();
    });

    it("shows no counts line", () => {
      expect(screen.queryByTestId("dashboard-counts-line")).toBeNull();
    });
  });

  describe("given games coming soon", () => {
    const comingSoonGames = [
      comingSoonGame("Out Today Game", "2026-11-12"),
      comingSoonGame("Nine Days Out", "2026-11-21"),
    ];

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(2026, 10, 12, 12));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    describe("and three Playing games with a queue", () => {
      beforeEach(() => {
        renderPage({
          ...threePlayingAndQueue,
          comingSoonCandidates: comingSoonGames,
        });
      });

      it("shows Coming soon after Also playing and before the counts", () => {
        const inPageOrder = [
          elements.getUpNext(),
          elements.getAlsoPlaying(),
          elements.getComingSoon(),
          elements.getCounts(),
        ];
        expect(sortedByPagePosition(inPageOrder)).toEqual(inPageOrder);
      });

      it("lists the games coming soon", () => {
        expect(
          within(elements.getComingSoon()).getByText("Out today")
        ).toBeVisible();
        expect(
          within(elements.getComingSoon()).getByText("Out Today Game")
        ).toBeVisible();
      });
    });

    describe("and nothing is Playing", () => {
      beforeEach(() => {
        renderPage(
          makeData({
            upNextQueue: [queued(1, "Disco")],
            upNextTotal: 1,
            counts: { WANT: 1, PLAYING: 0, DONE: 0 },
            comingSoonCandidates: comingSoonGames,
          })
        );
      });

      it("shows Coming soon after Nothing playing right now and before the counts", () => {
        const inPageOrder = [
          screen.getByText("Nothing playing right now"),
          elements.getComingSoon(),
          elements.getCounts(),
        ];
        expect(sortedByPagePosition(inPageOrder)).toEqual(inPageOrder);
      });
    });

    describe("and the Continue? panel has a tinted cover", () => {
      beforeEach(() => {
        renderPage(
          makeData({
            playing: [
              playing(1, "Hades", { coverHue: 200, coverChroma: 0.04 }),
              playing(2, "Celeste"),
            ],
            upNextQueue: [queued(1, "Disco")],
            upNextTotal: 1,
            counts: { WANT: 1, PLAYING: 2, DONE: 0 },
            comingSoonCandidates: comingSoonGames,
          })
        );
      });

      it("tints only the Continue? panel", () => {
        const tinted = elements.getTintedSurfaces();
        expect(tinted).toHaveLength(1);
        expect(
          within(tinted[0] as HTMLElement).getByRole("heading", {
            name: "Continue Hades?",
          })
        ).toBeVisible();
      });

      it("has no tint inside Coming soon", () => {
        expect(elements.queryTintIn(elements.getComingSoon())).toBeNull();
      });
    });
  });

  describe("given suggestions and games coming soon", () => {
    const comingSoonGames = [comingSoonGame("Out Today Game", "2026-11-12")];

    beforeEach(() => {
      homeSuggestions.current = [tasteSuggestion];
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(2026, 10, 12, 12));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    describe("and three Playing games", () => {
      beforeEach(() => {
        renderPage(
          makeData({
            ...threePlayingAndQueue,
            comingSoonCandidates: comingSoonGames,
          })
        );
      });

      it("shows Something else? after Also playing and before Coming soon", () => {
        const inPageOrder = [
          elements.getAlsoPlaying(),
          elements.getSuggestions(),
          elements.getComingSoon(),
        ];
        expect(sortedByPagePosition(inPageOrder)).toEqual(inPageOrder);
      });
    });

    describe("and nothing is Playing", () => {
      beforeEach(() => {
        renderPage(
          makeData({
            upNextQueue: [queued(1, "Disco")],
            upNextTotal: 1,
            counts: { WANT: 1, PLAYING: 0, DONE: 0 },
            comingSoonCandidates: comingSoonGames,
          })
        );
      });

      it("shows Something else? after Nothing playing right now and before Coming soon", () => {
        const inPageOrder = [
          screen.getByText("Nothing playing right now"),
          elements.getSuggestions(),
          elements.getComingSoon(),
        ];
        expect(sortedByPagePosition(inPageOrder)).toEqual(inPageOrder);
      });
    });
  });

  describe("given three Playing games and a suggestion", () => {
    beforeEach(async () => {
      homeSuggestions.current = [tasteSuggestion];
      setStatusFnMock.mockResolvedValue({
        status: "PLAYING",
        upNextPosition: null,
        undo: { snapshot: {}, createdPlayId: null, closedPlayId: null },
      });
      invalidateMock.mockResolvedValue(undefined);
      renderPage(threePlayingAndQueue);
      await userEvent.click(
        screen.getByRole("button", {
          name: "Start playing Alien Isolation",
        })
      );
    });

    it("starts the suggested game without asking a second question", async () => {
      expect(
        await screen.findByText("Alien Isolation is now Playing")
      ).toBeVisible();
      expect(elements.getHeadingsAbout("Alien Isolation")).toEqual([]);
      expect(elements.getQuestion("Continue Hades?")).toBeVisible();
    });
  });

  describe("given no suggestions", () => {
    beforeEach(() => {
      renderPage(threePlayingAndQueue);
    });

    it("shows no Something else? section", () => {
      expect(
        screen.queryByRole("region", { name: "Something else?" })
      ).toBeNull();
    });
  });

  describe("given nothing is coming soon", () => {
    beforeEach(() => {
      renderPage(threePlayingAndQueue);
    });

    it("shows no Coming soon section", () => {
      expect(elements.queryComingSoon()).toBeNull();
    });

    it("offers no See all upcoming link", () => {
      expect(
        screen.queryByRole("link", { name: "See all upcoming" })
      ).toBeNull();
    });
  });

  describe("given the year in review is unopened", () => {
    beforeEach(() => {
      renderPage(threePlayingAndQueue, unopenedYearReview);
    });

    it("opens the recap from the card", () => {
      expect(elements.getOpenButton()).toHaveAttribute(
        "href",
        "/u/ada/year-in-review/2026"
      );
    });

    it("shows the card above the Continue? question", () => {
      const inPageOrder = [
        elements.getYearReviewHeading(),
        elements.getQuestion("Continue Hades?"),
      ];
      expect(sortedByPagePosition(inPageOrder)).toEqual(inPageOrder);
    });
  });

  describe("given the year in review is unopened on desktop", () => {
    beforeEach(() => {
      isDesktop.current = true;
      renderPage(threePlayingAndQueue, unopenedYearReview);
    });

    it("shows the card below the Home title and above the question", () => {
      const inPageOrder = [
        elements.getHomeTitle(),
        elements.getYearReviewHeading(),
        elements.getQuestion("Continue Hades?"),
      ];
      expect(sortedByPagePosition(inPageOrder)).toEqual(inPageOrder);
    });
  });

  describe("given the year in review was opened", () => {
    beforeEach(() => {
      renderPage(threePlayingAndQueue, { ...unopenedYearReview, opened: true });
    });

    it("shows the one-line link above the question", () => {
      const inPageOrder = [
        elements.getYearReviewLink(),
        elements.getQuestion("Continue Hades?"),
      ];
      expect(sortedByPagePosition(inPageOrder)).toEqual(inPageOrder);
    });

    it("no longer shows the card", () => {
      expect(elements.queryOpenButton()).toBeNull();
    });
  });

  describe("given no year in review is available", () => {
    it("shows nothing when the entry is null", () => {
      renderPage(threePlayingAndQueue, null);
      expect(elements.queryYearReview()).toBeNull();
    });

    it("shows nothing when the entry is omitted", () => {
      renderPage(threePlayingAndQueue);
      expect(elements.queryYearReview()).toBeNull();
    });
  });
});
