import { QueryClient } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { YearReviewPageData } from "@/features/view-year-review";
import {
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "@/shared/lib/errors";

import { routeTree } from "../../routeTree.gen";

const {
  counts,
  resolves,
  session,
  signedInUser,
  getUpcomingReleasesFnMock,
  getYearReviewPageDataFnMock,
  markYearReviewOpenedFnMock,
} = vi.hoisted(() => ({
  counts: { currentUser: 0, connections: 0, profilePage: 0 },
  resolves:
    <T,>(value: T) =>
    async () =>
      value,
  session: { signedIn: true },
  signedInUser: {
    id: "user-1",
    name: "Test User",
    username: null,
    image: null,
  },
  getUpcomingReleasesFnMock: vi.fn(),
  getYearReviewPageDataFnMock: vi.fn(),
  markYearReviewOpenedFnMock: vi.fn(),
}));

vi.mock("@env", () => ({
  env: new Proxy(
    {},
    {
      get: (_target, key) =>
        key === "LOG_LEVEL"
          ? "silent"
          : key === "NODE_ENV"
            ? "test"
            : "https://cognito-idp.us-east-1.amazonaws.com/us-east-1_test",
    }
  ),
}));

vi.mock("@/shared/api/get-site-origin", () => ({
  getSiteOriginFn: async () => "https://example.test",
}));

vi.mock("@/entities/session/api/get-current-user", () => ({
  getCurrentUserFn: async () => {
    counts.currentUser += 1;
    return {
      user: session.signedIn ? signedInUser : null,
      statusModelNoticePending: false,
    };
  },
}));

vi.mock("@/features/profile-overview/api", () => ({
  getPublicProfilePageDataFn: async () => {
    counts.profilePage += 1;
    return {
      profile: { id: "user-2", name: "Other", username: "other", image: null },
      stats: {},
      followerCount: 0,
      followingCount: 0,
      isFollowing: false,
      viewerId: null,
      activity: null,
      libraryItems: [],
    };
  },
}));

vi.mock("@/features/view-activity-feed/api", () => ({
  getActivityFeedFn: resolves({ items: [], nextCursor: null }),
  getActivityForUserFn: resolves({ items: [], nextCursor: null }),
}));

vi.mock("@/features/setup-profile/api/get-profile-setup-status", () => ({
  getProfileSetupStatusFn: resolves({
    needsSetup: true,
    suggestedUsername: "suggested",
  }),
}));

vi.mock("@/features/social-discovery/api", () => ({
  listConnectionsFn: async () => {
    counts.connections += 1;
    return {
      profile: { id: "user-2", name: "Other", username: "other", image: null },
      entries: [],
      total: 0,
    };
  },
}));

vi.mock("@/features/upcoming-releases/api/get-upcoming-releases", () => ({
  getUpcomingReleasesFn: getUpcomingReleasesFnMock,
}));

vi.mock("#/features/auth-email-sign-in/api/get-email-sign-in-enabled", () => ({
  getEmailSignInEnabledFn: resolves({ credentialsEnabled: false }),
}));

vi.mock("@/widgets/auth-page", () => ({
  AuthPageView: () => <div data-testid="sign-in-page" />,
}));

vi.mock("@/features/journal-timeline", () => ({
  getJournalTimelinePageDataFn: resolves([]),
  getJournalGameOptionsFn: resolves([]),
  getJournalEntryPageDataFn: resolves({
    id: "entry-1",
    title: "Entry",
    content: "Body",
  }),
}));

vi.mock("@/features/edit-journal-entry", () => ({
  EditJournalEntryForm: () => <div data-testid="edit-form" />,
}));

vi.mock("@/widgets/journal-timeline-page", () => ({
  JournalTimelinePage: () => <div data-testid="journal-list" />,
}));

vi.mock("@/widgets/journal-entry-page", () => ({
  JournalEntryPage: () => <div data-testid="journal-detail" />,
}));

vi.mock("@/widgets/profile-setup-page", () => ({
  ProfileSetupForm: () => <div data-testid="profile-setup-form" />,
}));

vi.mock("@/widgets", () => ({
  UserConnectionsPage: ({ kind }: { kind: string }) => (
    <div data-testid={`user-list-${kind}`} />
  ),
  ProfileOverview: () => <div data-testid="profile-overview" />,
  ProfileActivityTab: () => null,
}));

vi.mock("@/widgets/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/widgets/app-sidebar", () => ({ AppSidebar: () => null }));
vi.mock("@/widgets/app-mobile-topbar", () => ({ AppMobileTopbar: () => null }));
vi.mock("@/widgets/app-bottom-nav", () => ({ AppBottomNav: () => null }));
vi.mock("@/widgets/global-action-host", () => ({
  GlobalActionHost: () => null,
  LogFormHost: () => <div data-testid="compose-form" />,
}));
vi.mock("@/features/command-palette", () => ({
  CommandPalette: () => null,
  openCommandPalette: vi.fn(),
}));
vi.mock("@/features/whats-new", () => ({ WhatsNewModal: () => null }));
vi.mock("@/features/storefront-sync", () => ({ SyncNoticeHost: () => null }));
vi.mock("@tanstack/react-devtools", () => ({ TanStackDevtools: () => null }));
vi.mock("@tanstack/react-router-devtools", () => ({
  TanStackRouterDevtoolsPanel: () => null,
}));

vi.mock("@/app/time-zone-cookie", () => ({ TimeZoneCookie: () => null }));

vi.mock("@/features/view-year-review/api/get-year-review-page-data", () => ({
  getYearReviewPageDataFn: getYearReviewPageDataFnMock,
}));

vi.mock("@/features/view-year-review/api/mark-year-review-opened", () => ({
  markYearReviewOpenedFn: markYearReviewOpenedFnMock,
}));

vi.mock("@/features/set-game-of-the-year", () => ({
  GameOfTheYearCard: ({
    handle,
    gotyKey,
  }: {
    handle: string;
    gotyKey: string | null;
  }) => (
    <div
      data-testid="goty-card"
      data-handle={handle}
      data-goty-key={String(gotyKey)}
    />
  ),
}));

vi.mock("@/widgets/year-review-page", () => ({
  YearReviewPage: ({
    content,
    isOpen,
    gameOfTheYear,
  }: {
    content: { year: number };
    isOpen: boolean;
    gameOfTheYear?: ReactNode;
  }) => (
    <div
      data-testid="year-review-page"
      data-year={String(content.year)}
      data-open={String(isOpen)}
    >
      {gameOfTheYear}
    </div>
  ),
}));

const DEVICE_TIME_ZONE = "Asia/Tokyo";

const elements = {
  getRecap: () => screen.getByTestId("year-review-page"),
  findRecap: () => screen.findByTestId("year-review-page"),
  queryRecap: () => screen.queryByTestId("year-review-page"),
  findNotFoundHeading: () =>
    screen.findByRole("heading", { name: "Page not found" }),
  findUnreadableHeading: () =>
    screen.findByRole("heading", {
      name: "We can't show this year in review",
    }),
  findSignInHeading: () =>
    screen.findByRole("heading", { name: "Sign in required" }),
  getSignInLink: () => screen.getByRole("link", { name: "Sign in" }),
  queryGameOfTheYearCard: () => screen.queryByTestId("goty-card"),
  getLoadingStatus: () =>
    screen.getByRole("status", { name: "Loading your year in review" }),
};

function readyPageData(
  overrides: Partial<Extract<YearReviewPageData, { kind: "ready" }>> = {}
): YearReviewPageData {
  return {
    kind: "ready",
    state: "OPEN",
    timeZone: DEVICE_TIME_ZONE,
    content: { v: 1, year: 2026, games: {}, gotyCandidates: [] } as never,
    gotyKey: null,
    listedYears: [2026],
    handle: "alice",
    ...overrides,
  };
}

const renderAt = async (path: string) => {
  const queryClient = new QueryClient();
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient },
  });
  setupRouterSsrQueryIntegration({ router, queryClient });
  await act(async () => {
    render(<RouterProvider router={router} />);
    await router.load();
  });
  return router;
};

describe("/u/$username/year-in-review/$year", () => {
  beforeEach(() => {
    session.signedIn = true;
    getYearReviewPageDataFnMock.mockReset();
    markYearReviewOpenedFnMock.mockReset();
    markYearReviewOpenedFnMock.mockResolvedValue(undefined);
    document.cookie = "tz=; Path=/; Max-Age=0";
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
      timeZone: DEVICE_TIME_ZONE,
    } as Intl.ResolvedDateTimeFormatOptions);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("given a recap with game of the year candidates", () => {
    beforeEach(async () => {
      document.cookie = `tz=${DEVICE_TIME_ZONE}; Path=/`;
      getYearReviewPageDataFnMock.mockResolvedValue(
        readyPageData({
          content: {
            v: 1,
            year: 2026,
            games: {},
            gotyCandidates: ["lib:1"],
          } as never,
          gotyKey: "lib:1",
        })
      );
      await renderAt("/u/alice/year-in-review/2026");
    });

    it("hands the page the card for the address's handle and the saved pick", async () => {
      await elements.findRecap();
      const card = await screen.findByTestId("goty-card");
      expect(card.dataset.handle).toBe("alice");
      expect(card.dataset.gotyKey).toBe("lib:1");
    });
  });

  describe("given the recap is ready", () => {
    beforeEach(async () => {
      document.cookie = `tz=${DEVICE_TIME_ZONE}; Path=/`;
      getYearReviewPageDataFnMock.mockResolvedValue(readyPageData());
      await renderAt("/u/alice/year-in-review/2026");
    });

    it("renders the year in review page for that year", async () => {
      expect((await elements.findRecap()).dataset.year).toBe("2026");
    });

    it("marks the recap open while the year is open", async () => {
      expect(elements.getRecap().dataset.open).toBe("true");
    });

    it("asks for the address's handle and year", () => {
      expect(getYearReviewPageDataFnMock).toHaveBeenCalledWith({
        data: { handle: "alice", year: "2026" },
      });
    });

    it("loads the page data once when the time zone matches the device", () => {
      expect(getYearReviewPageDataFnMock).toHaveBeenCalledTimes(1);
    });

    it("offers no game of the year card without candidates", () => {
      expect(elements.queryGameOfTheYearCard()).toBeNull();
    });

    it("marks the open year's recap opened once, from the browser", () => {
      expect(markYearReviewOpenedFnMock).toHaveBeenCalledTimes(1);
      expect(markYearReviewOpenedFnMock).toHaveBeenCalledWith({
        data: { year: 2026 },
      });
    });
  });

  describe("given the recap is closed", () => {
    beforeEach(async () => {
      getYearReviewPageDataFnMock.mockResolvedValue(
        readyPageData({ state: "CLOSED" })
      );
      await renderAt("/u/alice/year-in-review/2026");
    });

    it("marks the recap as no longer open", async () => {
      expect((await elements.findRecap()).dataset.open).toBe("false");
    });

    it("does not mark it opened", async () => {
      await elements.findRecap();
      expect(markYearReviewOpenedFnMock).not.toHaveBeenCalled();
    });
  });

  describe("given the address is not the viewer's own", () => {
    beforeEach(async () => {
      getYearReviewPageDataFnMock.mockRejectedValue(
        new NotFoundError("Year in review not found")
      );
      await renderAt("/u/someone-else/year-in-review/2026");
    });

    it("renders the root Page not found surface", async () => {
      expect(await elements.findNotFoundHeading()).toBeInTheDocument();
    });

    it("shows no recap", () => {
      expect(elements.queryRecap()).not.toBeInTheDocument();
    });
  });

  describe("given the stored recap cannot be read", () => {
    beforeEach(async () => {
      getYearReviewPageDataFnMock.mockRejectedValue(
        new ValidationError("Year in review content cannot be read", {
          year: 2026,
          version: 99,
        })
      );
      await renderAt("/u/alice/year-in-review/2026");
    });

    it("shows the route's own error message instead of crashing", async () => {
      expect(await elements.findUnreadableHeading()).toBeInTheDocument();
      expect(screen.getByRole("alert")).toBeInTheDocument();
    });

    it("shows no recap", () => {
      expect(elements.queryRecap()).not.toBeInTheDocument();
    });
  });

  describe("given the session expired while loading the recap", () => {
    beforeEach(async () => {
      getYearReviewPageDataFnMock.mockRejectedValue(
        new UnauthorizedError("Sign in required")
      );
      await renderAt("/u/alice/year-in-review/2026");
    });

    it("offers a way to sign in", async () => {
      await elements.findSignInHeading();
      expect(elements.getSignInLink()).toHaveAttribute("href", "/login");
    });
  });

  describe("given the address uses the generated handle of a viewer with a username", () => {
    let router: Awaited<ReturnType<typeof renderAt>>;

    beforeEach(async () => {
      document.cookie = `tz=${DEVICE_TIME_ZONE}; Path=/`;
      getYearReviewPageDataFnMock.mockImplementation(
        async ({ data }: { data: { handle: string } }) =>
          data.handle === "alice"
            ? readyPageData()
            : { kind: "canonical", handle: "alice" }
      );
      router = await renderAt("/u/generated-handle/year-in-review/2026");
      await elements.findRecap();
    });

    it("moves the address to the username", () => {
      expect(router.state.location.pathname).toBe(
        "/u/alice/year-in-review/2026"
      );
    });
  });

  describe("given the first visit has no time-zone cookie", () => {
    let finishReload: (value: YearReviewPageData) => void;

    beforeEach(async () => {
      getYearReviewPageDataFnMock
        .mockResolvedValueOnce({ kind: "needs-time-zone" })
        .mockImplementationOnce(
          () =>
            new Promise<YearReviewPageData>((resolve) => {
              finishReload = resolve;
            })
        );
      await renderAt("/u/alice/year-in-review/2026");
    });

    it("shows a loading skeleton instead of a recap", async () => {
      await waitFor(() => expect(elements.getLoadingStatus()).toBeVisible());
      expect(elements.queryRecap()).not.toBeInTheDocument();
    });

    it("writes the device time zone cookie", async () => {
      await waitFor(() => expect(document.cookie).toBe("tz=Asia/Tokyo"));
    });

    it("reloads the page data once, then shows the recap", async () => {
      await waitFor(() =>
        expect(getYearReviewPageDataFnMock).toHaveBeenCalledTimes(2)
      );
      await act(async () => {
        finishReload(readyPageData());
      });
      await elements.findRecap();
      expect(getYearReviewPageDataFnMock).toHaveBeenCalledTimes(2);
    });
  });

  describe("given the server used a different time zone than the device", () => {
    beforeEach(async () => {
      document.cookie = "tz=Europe/Berlin; Path=/";
      getYearReviewPageDataFnMock
        .mockResolvedValueOnce(readyPageData({ timeZone: "Europe/Berlin" }))
        .mockResolvedValue(readyPageData({ timeZone: DEVICE_TIME_ZONE }));
      await renderAt("/u/alice/year-in-review/2026");
    });

    it("rewrites the cookie to the device time zone", async () => {
      await waitFor(() => expect(document.cookie).toBe("tz=Asia/Tokyo"));
    });

    it("reloads the page data exactly once more", async () => {
      await waitFor(() =>
        expect(getYearReviewPageDataFnMock).toHaveBeenCalledTimes(2)
      );
      await elements.findRecap();
      expect(getYearReviewPageDataFnMock).toHaveBeenCalledTimes(2);
    });
  });
});
