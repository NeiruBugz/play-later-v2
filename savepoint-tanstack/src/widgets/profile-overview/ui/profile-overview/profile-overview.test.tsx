import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { LibraryStats } from "@/entities/library-item/api/get-library-stats.server";
import type { Profile } from "@/entities/profile/model/types";
import type { YearReviewProfileEntry } from "@/entities/year-review";

import { ProfileOverview } from "./profile-overview";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    params,
    preload,
    ...rest
  }: {
    children: React.ReactNode;
    to: string;
    params?: Record<string, string>;
    preload?: false;
  } & React.HTMLAttributes<HTMLAnchorElement>) => (
    <a
      data-preload={String(preload)}
      href={Object.entries(params ?? {}).reduce(
        (resolved, [name, value]) => resolved.replace(`$${name}`, value),
        to
      )}
      {...rest}
    >
      {children}
    </a>
  ),
}));

vi.mock("@/features/upload-avatar", () => ({
  AvatarUpload: ({ label }: { label?: string }) => (
    <div data-testid="avatar-upload-mock">{label ?? "Upload avatar"}</div>
  ),
}));

const stubProfile: Profile = {
  id: "user-stub-1",
  name: "Stub User",
  username: "stubuser",
  image: null,
  isPublicProfile: true,
};

const stubStats: LibraryStats = {
  want: 3,
  playing: 1,
  done: 5,
  recentGames: [
    {
      gameId: "game-1",
      slug: "balatro",
      title: "Balatro",
      coverImage: "/covers/balatro.jpg",
      lastPlayed: new Date("2026-05-07T12:00:00.000Z"),
    },
  ],
  journalCount: 3,
};

const elements = {
  getEditProfileLink: () => screen.getByRole("link", { name: "Edit Profile" }),
  queryEditProfileLink: () =>
    screen.queryByRole("link", { name: "Edit Profile" }),
  getOverviewTab: () => screen.getByRole("tab", { name: "Overview" }),
  getLibraryTab: () => screen.getByRole("tab", { name: "Library" }),
  getActivityTab: () => screen.getByRole("tab", { name: "Activity" }),
  queryRecentlyPlayed: () => screen.queryByTestId("overview-recently-played"),
  queryLibraryEmpty: () => screen.queryByTestId("profile-library-empty"),
  queryLibrarySlot: () => screen.queryByTestId("profile-library-slot"),
  queryActivityEmpty: () => screen.queryByTestId("profile-activity-empty"),
  getHeroBanner: () => screen.getByTestId("profile-hero-banner"),
  getStatRow: () => screen.getByTestId("profile-stat-row"),
  getPrimaryAction: () => screen.getByTestId("profile-primary-action"),
  queryPrimaryAction: () => screen.queryByTestId("profile-primary-action"),
  getTabStrip: () => screen.getByTestId("profile-tab-strip"),
  getIdentityBlock: () => screen.getByTestId("profile-identity-block"),
  getYearInReviewLink: () =>
    screen.getByRole("link", { name: "Year in review Only you" }),
  queryYearInReviewLink: () =>
    screen.queryByRole("link", { name: /Year in review/ }),
  getOwnerActions: () => screen.getByTestId("profile-primary-action"),
};

const yearReviewEntry: YearReviewProfileEntry = {
  years: [2026, 2027],
  handle: "ada",
};

const actions = {
  clickLibraryTab: () => userEvent.click(elements.getLibraryTab()),
  clickActivityTab: () => userEvent.click(elements.getActivityTab()),
};

describe("ProfileOverview", () => {
  describe("given isOwnProfile is true", () => {
    it("renders the change-avatar overlay trigger", () => {
      render(
        <ProfileOverview profile={stubProfile} stats={stubStats} isOwnProfile />
      );
      expect(screen.getByText("Change avatar")).toBeDefined();
    });

    it("separates each social count from its label with a space", () => {
      render(
        <ProfileOverview
          profile={stubProfile}
          stats={stubStats}
          followerCount={1}
          followingCount={2}
        />
      );
      expect(screen.getByRole("link", { name: "1 Followers" })).toBeDefined();
      expect(screen.getByRole("link", { name: "2 Following" })).toBeDefined();
    });

    it("renders the Edit Profile button linking to /settings/profile", () => {
      render(
        <ProfileOverview profile={stubProfile} stats={stubStats} isOwnProfile />
      );
      // Renders once for mobile (full-width) and once for desktop — both point to the same route.
      const links = screen.getAllByRole("link", { name: "Edit Profile" });
      expect(links.length).toBeGreaterThan(0);
      for (const link of links) {
        expect(link).toHaveAttribute("href", "/settings/profile");
      }
    });
  });

  describe("given the owner's own profile", () => {
    it("links to the Settings list so a phone user can reach it", () => {
      render(
        <ProfileOverview profile={stubProfile} stats={stubStats} isOwnProfile />
      );
      const links = screen.getAllByRole("link", { name: "Settings" });
      expect(links.length).toBeGreaterThan(0);
      for (const link of links) {
        expect(link).toHaveAttribute("href", "/settings");
      }
    });

    it("hides the Settings link from other viewers", () => {
      render(
        <ProfileOverview
          profile={stubProfile}
          stats={stubStats}
          isOwnProfile={false}
        />
      );
      expect(screen.queryByRole("link", { name: "Settings" })).toBeNull();
    });
  });

  describe("given recently played games", () => {
    it("titles the section Playing, matching its content", () => {
      render(
        <ProfileOverview
          profile={stubProfile}
          stats={stubStats}
          isOwnProfile={false}
        />
      );
      expect(screen.getByRole("heading", { name: "Playing" })).toBeVisible();
      expect(screen.queryByText(/recently played/i)).toBeNull();
    });

    it("links each tile to the game's slug page", () => {
      render(
        <ProfileOverview
          profile={stubProfile}
          stats={stubStats}
          isOwnProfile={false}
        />
      );
      const tile = screen.getByTestId("overview-recently-played-entry");
      expect(tile).toHaveAttribute("href", "/games/balatro");
    });
  });

  describe("given isOwnProfile is false (public viewer)", () => {
    it("does not render the change-avatar overlay trigger", () => {
      render(
        <ProfileOverview
          profile={stubProfile}
          stats={stubStats}
          isOwnProfile={false}
        />
      );
      expect(screen.queryByText("Change avatar")).toBeNull();
    });

    it("does not render the Edit Profile button", () => {
      render(
        <ProfileOverview
          profile={stubProfile}
          stats={stubStats}
          isOwnProfile={false}
        />
      );
      expect(elements.queryEditProfileLink()).toBeNull();
    });
  });

  describe("given any viewer (default tab)", () => {
    it("defaults to the Overview tab showing the Playing section", () => {
      render(<ProfileOverview profile={stubProfile} stats={stubStats} />);
      expect(elements.queryRecentlyPlayed()).not.toBeNull();
    });

    it("renders the hero banner without an inline color style", () => {
      render(<ProfileOverview profile={stubProfile} stats={stubStats} />);
      expect(elements.getHeroBanner()).not.toHaveAttribute("style");
    });

    it("renders five inline stat items in the compact header stat row", () => {
      render(<ProfileOverview profile={stubProfile} stats={stubStats} />);
      expect(screen.getAllByTestId("profile-stat-item").length).toBe(5);
    });

    it("shows Want, Playing and Done counts and no played / completed stat", () => {
      render(<ProfileOverview profile={stubProfile} stats={stubStats} />);
      const statTexts = screen
        .getAllByTestId("profile-stat-item")
        .map((item) => item.textContent);
      expect(statTexts).toEqual([
        "9in library",
        "3want",
        "1playing",
        "5done",
        "3notes",
      ]);
      expect(screen.queryByText("played")).toBeNull();
      expect(screen.queryByText("completed")).toBeNull();
    });
  });

  describe("given the Library tab is selected without a library slot", () => {
    it("renders the library empty-state placeholder", async () => {
      render(<ProfileOverview profile={stubProfile} stats={stubStats} />);
      await actions.clickLibraryTab();
      expect(elements.queryLibraryEmpty()).not.toBeNull();
    });
  });

  describe("given the Library tab is selected with a library slot", () => {
    beforeEach(async () => {
      render(
        <ProfileOverview
          profile={stubProfile}
          stats={stubStats}
          librarySlot={<div data-testid="profile-library-slot">Library</div>}
        />
      );
      await actions.clickLibraryTab();
    });

    it("renders the provided library content", () => {
      expect(elements.queryLibrarySlot()).not.toBeNull();
    });

    it("does not render the empty-state placeholder", () => {
      expect(elements.queryLibraryEmpty()).toBeNull();
    });
  });

  describe("given the Activity tab is selected", () => {
    it("renders the activity empty-state placeholder", async () => {
      render(<ProfileOverview profile={stubProfile} stats={stubStats} />);
      await actions.clickActivityTab();
      expect(elements.queryActivityEmpty()).not.toBeNull();
    });
  });

  // AC PRO-1: compact header — content starts high with a sticky tab strip
  describe("given any viewer (AC PRO-1 compact header)", () => {
    beforeEach(() => {
      render(<ProfileOverview profile={stubProfile} stats={stubStats} />);
    });

    it("renders a compact horizontal stat row inside the identity block", () => {
      expect(elements.getStatRow()).toBeDefined();
    });

    it("stat row contains exactly 5 inline stat items (in library / want / playing / done / notes)", () => {
      const row = elements.getStatRow();
      const items = within(row).getAllByTestId("profile-stat-item");
      expect(items.length).toBe(5);
    });

    it("stat row is inside the identity block", () => {
      const identityBlock = elements.getIdentityBlock();
      const row = within(identityBlock).getByTestId("profile-stat-row");
      expect(row).toBeDefined();
    });

    it("renders the sticky tab strip with a sticky position class", () => {
      const tabStrip = elements.getTabStrip();
      expect(tabStrip.className).toContain("sticky");
    });

    it("tab strip contains the Overview, Library and Activity tabs", () => {
      const tabStrip = elements.getTabStrip();
      expect(
        within(tabStrip).getByRole("tab", { name: "Overview" })
      ).toBeDefined();
      expect(
        within(tabStrip).getByRole("tab", { name: "Library" })
      ).toBeDefined();
      expect(
        within(tabStrip).getByRole("tab", { name: "Activity" })
      ).toBeDefined();
    });
  });

  // AC PRO-2: primary action is full-width and below the identity block (not squeezed into the name row)
  describe("given isOwnProfile is true (AC PRO-2 full-width primary action)", () => {
    beforeEach(() => {
      render(
        <ProfileOverview profile={stubProfile} stats={stubStats} isOwnProfile />
      );
    });

    it("renders the primary action with data-testid profile-primary-action", () => {
      expect(elements.getPrimaryAction()).toBeDefined();
    });

    it("primary action has a full-width class (w-full)", () => {
      expect(elements.getPrimaryAction().className).toContain("w-full");
    });

    it("primary action is NOT an ancestor of the h1 heading — action comes after name, not around it", () => {
      // AC PRO-2: the action must not wrap or contain the name heading.
      // Being siblings in the identity block is fine; the action must simply
      // come after the name block rather than being jammed inline with it.
      const heading = screen.getByRole("heading", { level: 1 });
      const primaryAction = elements.getPrimaryAction();
      expect(primaryAction.contains(heading)).toBe(false);
    });
  });

  describe("given isOwnProfile is false (AC PRO-2 no primary action for visitor)", () => {
    it("does not render a primary action when no headerActions slot is provided", () => {
      render(
        <ProfileOverview
          profile={stubProfile}
          stats={stubStats}
          isOwnProfile={false}
        />
      );
      expect(elements.queryPrimaryAction()).toBeNull();
    });
  });

  describe("given a headerActions slot is provided (AC PRO-2 custom primary action)", () => {
    it("renders the slot as the primary action with full-width wrapper", () => {
      render(
        <ProfileOverview
          profile={stubProfile}
          stats={stubStats}
          headerActions={<button data-testid="custom-action">Follow</button>}
        />
      );
      const primaryAction = elements.getPrimaryAction();
      expect(primaryAction).toBeDefined();
      expect(primaryAction.className).toContain("w-full");
      expect(within(primaryAction).getByTestId("custom-action")).toBeDefined();
    });
  });

  describe("given the owner has a listed year in review", () => {
    beforeEach(() => {
      render(
        <ProfileOverview
          profile={stubProfile}
          stats={stubStats}
          isOwnProfile
          yearReview={yearReviewEntry}
        />
      );
    });

    it("links to the newest listed year", () => {
      expect(elements.getYearInReviewLink()).toHaveAttribute(
        "href",
        "/u/ada/year-in-review/2027"
      );
    });

    it("does not preload the recap, so hovering never counts as opening it", () => {
      expect(elements.getYearInReviewLink()).toHaveAttribute(
        "data-preload",
        "false"
      );
    });

    it("sits on its own row below the owner actions", () => {
      const inPageOrder = [
        elements.getOwnerActions(),
        elements.getYearInReviewLink(),
      ];
      const [first] = [...inPageOrder].sort((a, b) =>
        a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
      );
      expect(first).toBe(elements.getOwnerActions());
      expect(elements.getOwnerActions()).not.toContainElement(
        elements.getYearInReviewLink()
      );
    });
  });

  describe("given the owner has no listed year in review", () => {
    it("shows no Year in review row when the entry is null", () => {
      render(
        <ProfileOverview
          profile={stubProfile}
          stats={stubStats}
          isOwnProfile
          yearReview={null}
        />
      );
      expect(elements.queryYearInReviewLink()).toBeNull();
    });

    it("shows no Year in review row when no year is listed", () => {
      render(
        <ProfileOverview
          profile={stubProfile}
          stats={stubStats}
          isOwnProfile
          yearReview={{ years: [], handle: "ada" }}
        />
      );
      expect(elements.queryYearInReviewLink()).toBeNull();
    });
  });

  describe("given another viewer is looking at the profile", () => {
    it("shows no Year in review row even when an entry is passed", () => {
      render(
        <ProfileOverview
          profile={stubProfile}
          stats={stubStats}
          isOwnProfile={false}
          yearReview={yearReviewEntry}
        />
      );
      expect(elements.queryYearInReviewLink()).toBeNull();
    });
  });
});
