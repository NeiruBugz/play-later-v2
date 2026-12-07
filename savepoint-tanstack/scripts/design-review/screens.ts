import { spawnSync } from "node:child_process";
import type { Locator, Page } from "@playwright/test";

export type ReviewContext = {
  username: string;
  otherUsername: string;
  librarySlugs: string[];
  journalEntryPath: string | null;
};

export class ScreenSkipped extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "ScreenSkipped";
  }
}

export type Screen = {
  id: string;
  auth: boolean;
  path?: string;
  open?: (page: Page, ctx: ReviewContext) => Promise<void>;
  skip?: string;
  viewports?: ("phone" | "desktop")[];
};

// Server-rendered controls do nothing until React hydrates, so an action is
// repeated until its effect shows up.
const repeatUntilVisible = async (
  action: () => Promise<void>,
  effect: Locator,
  attempts = 6
) => {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    await action();
    try {
      await effect.waitFor({ state: "visible", timeout: 1500 });
      return;
    } catch (error) {
      if (attempt === attempts) throw error;
    }
  }
};

const OPEN_SEARCH_PALETTE = async (page: Page) => {
  await repeatUntilVisible(
    () => page.keyboard.press("ControlOrMeta+k"),
    page.getByRole("dialog")
  );
};

const gotoGameLinkedFrom = async (
  page: Page,
  listingPath: string,
  pick: (slugs: string[]) => string | undefined
) => {
  await page.goto(listingPath);
  const hrefs = await page
    .locator('a[href^="/games/"]')
    .evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? ""));
  const slugs = hrefs
    .map((href) => href.replace("/games/", "").split(/[?#]/)[0] ?? "")
    .filter((slug) => slug && slug !== "search");
  const slug = pick(slugs);
  if (!slug) throw new ScreenSkipped(`no matching game link on ${listingPath}`);
  await page.goto(`/games/${slug}`);
};

const RECAP_YEAR = new Date().getFullYear();
const EMPTY_ACCOUNT_RECAP_HANDLE = "review-033-empty";

const recapPath = (handle: string) =>
  `/u/${handle}/year-in-review/${RECAP_YEAR}`;

const markOwnRecapUnopened = () => {
  const result = spawnSync(
    "docker",
    [
      "exec",
      "-i",
      process.env.REVIEW_DB_CONTAINER ?? "savepoint-postgres",
      "psql",
      "-v",
      "ON_ERROR_STOP=1",
      "-v",
      `email=${process.env.REVIEW_EMAIL ?? ""}`,
      "-U",
      "postgres",
      "-d",
      "savepoint-db",
    ],
    {
      input: `UPDATE "YearReview" SET "firstOpenedAt" = NULL WHERE year = ${RECAP_YEAR} AND "userId" = (SELECT id FROM "user" WHERE email = :'email');`,
      encoding: "utf8",
    }
  );
  if (result.error || result.status !== 0) {
    throw new Error(
      `could not reset the recap to unopened: ${result.error?.message ?? result.stderr}`
    );
  }
};

const signInAsEmptyAccount = async (page: Page) => {
  const email = process.env.REVIEW_EMPTY_EMAIL;
  const password = process.env.REVIEW_EMPTY_PASSWORD;
  if (!email || !password) {
    throw new ScreenSkipped(
      "set REVIEW_EMPTY_EMAIL and REVIEW_EMPTY_PASSWORD (the seeded audit_empty account)"
    );
  }
  const response = await page
    .context()
    .request.post("/api/auth/sign-in/email", {
      headers: { Origin: new URL(page.url()).origin },
      data: { email, password },
    });
  if (!response.ok()) {
    throw new Error(`audit_empty sign-in failed (${response.status()})`);
  }
};

const openGameOfTheYearPicker = async (page: Page, ctx: ReviewContext) => {
  await page.goto(recapPath(ctx.username));
  const change = page.getByRole("button", { name: "Change", exact: true });
  await change.waitFor({ state: "visible" });
  await repeatUntilVisible(() => change.click(), page.getByRole("dialog"));
};

const FIXTURE_GAME_SLUGS = {
  playing: "final-fantasy-ii",
  want: "resident-evil-2",
  doneLetGo: "crisis-core-final-fantasy-vii",
} as const;

const RELEASE_FIXTURE_GAME_SLUGS = {
  exactUpcoming: "netherwake",
  tba: "neon-district",
} as const;

export const SCREENS: Screen[] = [
  { id: "landing", auth: false, path: "/" },
  { id: "sign-in", auth: false, path: "/login" },
  {
    id: "profile-setup",
    auth: true,
    skip: "Reachable only for a user without a username (audit_empty); the review account has a profile, so /profile/setup redirects to /dashboard.",
  },
  { id: "home", auth: true, path: "/dashboard" },
  { id: "library", auth: true, path: "/library" },
  {
    id: "upcoming",
    auth: true,
    path: "/upcoming",
  },
  {
    id: "library-empty-filter",
    auth: true,
    path: "/library?platform=review-no-such-platform",
  },
  {
    id: "library-filters-sheet",
    auth: true,
    viewports: ["phone"],
    open: async (page) => {
      await page.goto("/library");
      const filters = page.getByRole("button", { name: "Open filters" });
      await repeatUntilVisible(() => filters.click(), page.getByRole("dialog"));
    },
  },
  {
    id: "library-remove-confirm",
    auth: true,
    open: async (page) => {
      await page.goto("/library");
      const menu = page.getByRole("button", { name: /^Actions for / }).first();
      await menu.waitFor({ state: "visible" });
      const removeItem = page.getByRole("menuitem", {
        name: "Remove from Library",
      });
      await repeatUntilVisible(() => menu.click(), removeItem);
      await removeItem.click();
      await page
        .getByRole("alertdialog")
        .or(page.getByRole("dialog"))
        .waitFor();
    },
  },
  {
    id: "game-in-library",
    auth: true,
    open: (page, ctx) =>
      gotoGameLinkedFrom(page, "/library", () => ctx.librarySlugs[0]),
  },
  {
    id: "game-playing",
    auth: true,
    path: `/games/${FIXTURE_GAME_SLUGS.playing}`,
  },
  { id: "game-want", auth: true, path: `/games/${FIXTURE_GAME_SLUGS.want}` },
  {
    id: "game-done",
    auth: true,
    path: `/games/${FIXTURE_GAME_SLUGS.doneLetGo}`,
  },
  {
    id: "game-releases",
    auth: true,
    path: `/games/${RELEASE_FIXTURE_GAME_SLUGS.exactUpcoming}`,
  },
  {
    id: "game-tba",
    auth: true,
    path: `/games/${RELEASE_FIXTURE_GAME_SLUGS.tba}`,
  },
  {
    id: "game-signed-out",
    auth: false,
    path: `/games/${FIXTURE_GAME_SLUGS.playing}`,
  },
  {
    id: "game-not-in-library",
    auth: true,
    open: (page, ctx) =>
      gotoGameLinkedFrom(page, `/u/${ctx.otherUsername}`, (slugs) =>
        slugs.find((slug) => !ctx.librarySlugs.includes(slug))
      ),
  },
  { id: "journal-list", auth: true, path: "/journal" },
  {
    id: "journal-entry",
    auth: true,
    open: async (page, ctx) => {
      if (!ctx.journalEntryPath) throw new ScreenSkipped("no journal entries");
      await page.goto(ctx.journalEntryPath);
    },
  },
  { id: "journal-compose", auth: true, path: "/journal/new" },
  {
    id: "journal-edit",
    auth: true,
    open: async (page, ctx) => {
      if (!ctx.journalEntryPath) throw new ScreenSkipped("no journal entries");
      await page.goto(`${ctx.journalEntryPath}/edit`);
    },
  },
  {
    id: "profile-own",
    auth: true,
    open: async (page, ctx) => {
      await page.goto(`/u/${ctx.username}`);
    },
  },
  {
    id: "profile-public",
    auth: false,
    open: async (page, ctx) => {
      await page.goto(`/u/${ctx.otherUsername}`);
    },
  },
  {
    id: "followers",
    auth: true,
    open: async (page, ctx) => {
      await page.goto(`/u/${ctx.username}/followers`);
    },
  },
  {
    id: "following",
    auth: true,
    open: async (page, ctx) => {
      await page.goto(`/u/${ctx.username}/following`);
    },
  },
  {
    id: "home-year-card",
    auth: true,
    open: async (page) => {
      markOwnRecapUnopened();
      await page.goto("/dashboard");
    },
  },
  {
    id: "year-in-review",
    auth: true,
    open: async (page, ctx) => {
      await page.goto(recapPath(ctx.username));
    },
  },
  {
    id: "year-in-review-picker",
    auth: true,
    open: openGameOfTheYearPicker,
  },
  {
    id: "profile-year-link",
    auth: true,
    open: async (page, ctx) => {
      await page.goto(recapPath(ctx.username));
      await page.goto(`/u/${ctx.username}`);
    },
  },
  { id: "settings-profile", auth: true, path: "/settings/profile" },
  { id: "settings-account", auth: true, path: "/settings/account" },
  { id: "settings-play", auth: true, path: "/settings/play" },
  { id: "search-results", auth: true, path: "/games/search?q=zelda" },
  {
    id: "quick-search",
    auth: true,
    open: async (page) => {
      await page.goto("/dashboard");
      await OPEN_SEARCH_PALETTE(page);
    },
  },
  { id: "add-game-sheet", auth: true, path: "/dashboard?action=add-game" },
  {
    id: "log-session-sheet",
    auth: true,
    path: "/dashboard?action=log-session",
  },
  {
    id: "not-found",
    auth: false,
    path: "/review-no-such-page",
  },
  {
    id: "loading-state",
    auth: true,
    skip: "Loading skeletons are transient; no deterministic hook to freeze them with seeded data.",
  },
  {
    id: "error-state",
    auth: true,
    skip: "Error states need a forced server failure; not reachable with seeded data.",
  },
  {
    id: "year-in-review-empty",
    auth: true,
    open: async (page) => {
      await signInAsEmptyAccount(page);
      await page.goto(recapPath(EMPTY_ACCOUNT_RECAP_HANDLE));
    },
  },
];
