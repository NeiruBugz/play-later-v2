/* eslint-disable testing-library/no-node-access -- the tint is exposed only as data attributes and custom properties on a role-less wrapper */
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { YearReviewContentV1 } from "@/entities/year-review";

import { YearReviewPage } from "./year-review-page";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params,
    children,
    ...rest
  }: {
    to: string;
    params: { slug: string };
    children: ReactNode;
  }) => (
    <a href={to.replace("$slug", params.slug)} {...rest}>
      {children}
    </a>
  ),
}));

function buildContent(
  overrides: Partial<YearReviewContentV1> = {}
): YearReviewContentV1 {
  return {
    v: 1,
    year: 2026,
    timeZone: "Europe/London",
    eveningMinutes: 105,
    isOpen: true,
    steamConnected: false,
    achievementsPrivate: false,
    games: {},
    numbers: {},
    months: [],
    highlights: { stayedNotes: [] },
    carried: { playing: [], upNext: [] },
    gotyCandidates: [],
    ...overrides,
  };
}

const activeYear = buildContent({
  numbers: {
    gamesPlayed: 14,
    minutesPlayed: 3720,
    started: 9,
    done: 4,
    notes: 23,
    busiestMonth: 3,
  },
});

const journeyYear = buildContent({
  numbers: { gamesPlayed: 2, minutesPlayed: 1470, started: 1 },
  games: {
    "lib:1": {
      kind: "library",
      title: "Blue Prince",
      slug: "blue-prince",
      tint: { hue: 250, chroma: 0.04 },
    },
    "lib:3": {
      kind: "library",
      title: "Metal Gear Solid Delta",
      slug: "metal-gear-solid-delta",
      tint: { hue: 140, chroma: 0.04 },
    },
  },
  months: [
    {
      month: 1,
      rows: [{ gameKey: "lib:1", parts: [{ type: "started" }], notes: [] }],
    },
  ],
  highlights: {
    first: "lib:1",
    mostEvenings: { gameKey: "lib:3", minutes: 1470 },
    stayedNotes: [],
  },
});

const continuingYear = buildContent({
  ...journeyYear,
  games: {
    ...journeyYear.games,
    "lib:9": {
      kind: "library",
      title: "Death Stranding 2",
      slug: "death-stranding-2",
      tint: { hue: 230, chroma: 0.04 },
    },
  },
  carried: { lead: "lib:9", playing: [], upNext: ["lib:1"] },
});

const OPEN_MESSAGE =
  "Nothing here yet for 2026. Your year in review fills in as you play.";

const elements = {
  getH1: () => screen.getByRole("heading", { level: 1 }),
  getH2s: () => screen.getAllByRole("heading", { level: 2 }),
  getRegions: () => screen.getAllByRole("region"),
  getOpening: () => document.querySelector("[data-variant='header']"),
  queryNumbers: () =>
    screen.queryByRole("region", { name: "The year in numbers" }),
  queryCounted: () => screen.queryByRole("region", { name: "What's counted" }),
  queryOpenMessage: () => screen.queryByText(OPEN_MESSAGE),
  queryClosedMessage: () =>
    screen.queryByText("Nothing was recorded for 2026."),
  queryNovemberLine: () => screen.queryByText(/November 2026/),
};

describe("YearReviewPage", () => {
  describe("given a year with activity", () => {
    it("has one page heading naming the year", () => {
      render(<YearReviewPage content={activeYear} isOpen />);
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      expect(elements.getH1()).toHaveAccessibleName("2026 Your year in review");
    });

    it("shows the sections in order, numbers first and the note last", () => {
      render(<YearReviewPage content={activeYear} isOpen />);
      expect(elements.getH2s().map((h2) => h2.textContent)).toEqual([
        "The year in numbers",
        "What's counted",
      ]);
      expect(elements.getRegions().map((region) => region.tagName)).toEqual([
        "SECTION",
        "SECTION",
      ]);
    });

    it("shows the figures the year has and no empty-year message", () => {
      render(<YearReviewPage content={activeYear} isOpen />);
      expect(screen.getByText("62 h")).toBeVisible();
      expect(screen.getByText("games played")).toBeVisible();
      expect(elements.queryOpenMessage()).toBeNull();
    });

    it("never shows a finished or let-go number", () => {
      render(<YearReviewPage content={activeYear} isOpen />);
      expect(document.body).not.toHaveTextContent(/finished|let go/i);
    });

    it("shows the note on what's counted with the November line in 2026", () => {
      render(<YearReviewPage content={activeYear} isOpen />);
      expect(elements.queryCounted()).toBeVisible();
      expect(elements.queryNovemberLine()).toBeVisible();
    });

    it("leaves the November line out of the 2027 recap", () => {
      render(
        <YearReviewPage
          content={buildContent({ year: 2027, numbers: { done: 1 } })}
          isOpen
        />
      );
      expect(elements.queryCounted()).toBeVisible();
      expect(elements.queryNovemberLine()).toBeNull();
    });
  });

  describe("given Steam achievements and private game details", () => {
    const PRIVATE_LINE =
      "Achievements aren't shown because your Steam game details are private.";

    it("shows the achievements figure from the numbers", () => {
      render(
        <YearReviewPage
          content={buildContent({
            steamConnected: true,
            numbers: { gamesPlayed: 3, achievements: 41 },
          })}
          isOpen
        />
      );
      expect(screen.getByText("achievements on Steam")).toBeVisible();
      expect(screen.getByText("41")).toBeVisible();
    });

    it("passes the private flag to the note on what's counted", () => {
      render(
        <YearReviewPage
          content={buildContent({
            steamConnected: true,
            achievementsPrivate: true,
            numbers: { gamesPlayed: 3 },
          })}
          isOpen
        />
      );
      expect(screen.getByText(PRIVATE_LINE)).toBeVisible();
      expect(screen.queryByText("achievements on Steam")).toBeNull();
    });

    it("leaves the line out when the details were public", () => {
      render(
        <YearReviewPage
          content={buildContent({
            steamConnected: true,
            numbers: { gamesPlayed: 3 },
          })}
          isOpen
        />
      );
      expect(screen.queryByText(PRIVATE_LINE)).toBeNull();
    });
  });

  describe("given a year with months and highlights", () => {
    it("shows numbers, then months, then highlights, then the note on what's counted", () => {
      render(<YearReviewPage content={journeyYear} isOpen />);
      expect(elements.getH2s().map((h2) => h2.textContent)).toEqual([
        "The year in numbers",
        "The year, month by month",
        "Highlights",
        "What's counted",
      ]);
    });

    it("puts the opening on the tint of the most-evenings game", () => {
      render(<YearReviewPage content={journeyYear} isOpen />);
      expect(elements.getOpening()).toHaveAttribute("data-tint", "on");
      expect(elements.getOpening()).toHaveStyle("--tint-h: 140");
    });
  });

  describe("given a game of the year slot", () => {
    it("shows it under Highlights", () => {
      render(
        <YearReviewPage
          content={journeyYear}
          isOpen
          gameOfTheYear={<p>Pick your game of the year</p>}
        />
      );
      const highlights = screen.getByRole("region", { name: "Highlights" });
      expect(
        within(highlights).getByText("Pick your game of the year")
      ).toBeVisible();
    });
  });

  describe("given a Steam-only game with the most evenings", () => {
    const steamYear = buildContent({
      numbers: { gamesPlayed: 1, minutesPlayed: 600 },
      games: { "steam:1": { kind: "steam", title: "Balatro", tint: null } },
      months: [
        {
          month: 3,
          rows: [
            {
              gameKey: "steam:1",
              parts: [{ type: "steamMinutes", minutes: 600 }],
              notes: [],
            },
          ],
        },
      ],
      highlights: {
        first: "steam:1",
        mostEvenings: { gameKey: "steam:1", minutes: 600 },
        stayedNotes: [],
      },
    });

    it("leaves the opening on the plain surface", () => {
      render(<YearReviewPage content={steamYear} isOpen />);
      expect(elements.getOpening()).toHaveAttribute("data-tint", "off");
    });

    it("links to no game page anywhere on the page", () => {
      render(<YearReviewPage content={steamYear} isOpen />);
      expect(screen.queryByRole("link")).toBeNull();
    });
  });

  describe("given Steam is connected", () => {
    it("adds the Steam lines to the note on what's counted", () => {
      render(
        <YearReviewPage
          content={buildContent({ ...activeYear, steamConnected: true })}
          isOpen
        />
      );
      expect(
        within(elements.queryCounted() as HTMLElement).getByText(
          "Sync Steam before the year ends to include December."
        )
      ).toBeVisible();
    });
  });

  describe("given Steam is not connected", () => {
    it("shows no Steam line in the note on what's counted", () => {
      render(<YearReviewPage content={activeYear} isOpen />);
      expect(
        screen.queryByText(
          "Sync Steam before the year ends to include December."
        )
      ).toBeNull();
    });
  });

  describe("given a year with something carried into the next one", () => {
    it("shows the closing section after the highlights and before the note on what's counted", () => {
      render(<YearReviewPage content={continuingYear} isOpen />);
      expect(elements.getH2s().map((h2) => h2.textContent)).toEqual([
        "The year in numbers",
        "The year, month by month",
        "Highlights",
        "Continue Death Stranding 2 in 2027?",
        "What's counted",
      ]);
    });

    it("asks the question while the recap is open", () => {
      render(<YearReviewPage content={continuingYear} isOpen />);
      expect(
        screen.getByRole("link", {
          name: "Continue Death Stranding 2 in 2027?",
        })
      ).toHaveAttribute("href", "/games/death-stranding-2");
    });

    it("says Carried into, with no question, once the recap is closed", () => {
      render(<YearReviewPage content={continuingYear} isOpen={false} />);
      expect(
        screen.getByRole("heading", { level: 2, name: "Carried into 2027" })
      ).toBeVisible();
      expect(screen.queryByText(/Continue Death Stranding 2/)).toBeNull();
    });
  });

  describe("given nothing Playing and Up Next empty", () => {
    it("leaves the closing section out", () => {
      render(<YearReviewPage content={journeyYear} isOpen />);
      expect(
        screen.queryByRole("heading", { name: /^Continue .* in 2027\?$/ })
      ).toBeNull();
      expect(
        screen.queryByRole("heading", { name: /^Carried into/ })
      ).toBeNull();
    });
  });

  describe("given a year with no game that has time", () => {
    it("leaves the opening on the plain surface", () => {
      render(<YearReviewPage content={activeYear} isOpen />);
      expect(elements.getOpening()).toHaveAttribute("data-tint", "off");
    });

    it("shows no months or highlights", () => {
      render(<YearReviewPage content={activeYear} isOpen />);
      expect(
        screen.queryByRole("region", { name: "The year, month by month" })
      ).toBeNull();
      expect(screen.queryByRole("region", { name: "Highlights" })).toBeNull();
    });
  });

  describe("given the only activity was one game marked Done", () => {
    it("shows 1 done and no empty-year message", () => {
      render(
        <YearReviewPage
          content={buildContent({ numbers: { done: 1 } })}
          isOpen
        />
      );
      expect(screen.getByText("done")).toBeVisible();
      expect(elements.queryOpenMessage()).toBeNull();
    });
  });

  describe("given an open recap with no activity", () => {
    it("shows only the opening and the fills-in-as-you-play message", () => {
      render(<YearReviewPage content={buildContent()} isOpen />);
      expect(elements.getH1()).toBeVisible();
      expect(elements.queryOpenMessage()).toBeVisible();
      expect(elements.queryNumbers()).toBeNull();
      expect(elements.queryCounted()).toBeNull();
    });
  });

  describe("given an open recap with no activity but a game Playing", () => {
    it("shows the opening, the message and the closing section, and no note", () => {
      render(
        <YearReviewPage
          content={buildContent({
            games: continuingYear.games,
            carried: { lead: "lib:9", playing: [], upNext: [] },
          })}
          isOpen
        />
      );
      expect(elements.queryOpenMessage()).toBeVisible();
      expect(
        screen.getByRole("heading", {
          level: 2,
          name: "Continue Death Stranding 2 in 2027?",
        })
      ).toBeVisible();
      expect(elements.queryCounted()).toBeNull();
    });
  });

  describe("given a closed recap with no activity", () => {
    it("shows the opening and the nothing-recorded message, with no numbers or note", () => {
      render(<YearReviewPage content={buildContent()} isOpen={false} />);
      expect(elements.getH1()).toBeVisible();
      expect(elements.queryClosedMessage()).toBeVisible();
      expect(elements.queryOpenMessage()).toBeNull();
      expect(elements.queryNumbers()).toBeNull();
      expect(elements.queryCounted()).toBeNull();
    });
  });

  describe("given more than one listed year", () => {
    it("shows the switcher between the opening and the numbers, with the shown year current", () => {
      render(
        <YearReviewPage
          content={activeYear}
          isOpen
          years={[2026, 2027]}
          handle="ada"
        />
      );
      const switcher = screen.getByRole("navigation", { name: "Years" });
      expect(
        within(switcher).getByRole("link", { name: "2026" })
      ).toHaveAttribute("aria-current", "page");
      expect(
        within(switcher).getByRole("link", { name: "2027" })
      ).not.toHaveAttribute("aria-current");
      const inPageOrder = [
        elements.getH1(),
        switcher,
        elements.queryNumbers()!,
      ];
      expect(
        [...inPageOrder].sort((a, b) =>
          a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
            ? -1
            : 1
        )
      ).toEqual(inPageOrder);
    });

    it("keeps the switcher in a year with no activity", () => {
      render(
        <YearReviewPage
          content={buildContent()}
          isOpen={false}
          years={[2026, 2027]}
          handle="ada"
        />
      );
      expect(screen.getByRole("navigation", { name: "Years" })).toBeVisible();
    });
  });

  describe("given a single listed year", () => {
    it("shows no switcher", () => {
      render(
        <YearReviewPage
          content={activeYear}
          isOpen
          years={[2026]}
          handle="ada"
        />
      );
      expect(screen.queryByRole("navigation", { name: "Years" })).toBeNull();
    });
  });

  describe("given the route passes no years", () => {
    it("shows no switcher", () => {
      render(<YearReviewPage content={activeYear} isOpen />);
      expect(screen.queryByRole("navigation", { name: "Years" })).toBeNull();
    });
  });
});
