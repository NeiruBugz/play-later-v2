import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { YearReviewContentV1 } from "@/entities/year-review";

import { YearReviewPage } from "./year-review-page";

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

const OPEN_MESSAGE =
  "Nothing here yet for 2026. Your year in review fills in as you play.";

const elements = {
  getH1: () => screen.getByRole("heading", { level: 1 }),
  getH2s: () => screen.getAllByRole("heading", { level: 2 }),
  getRegions: () => screen.getAllByRole("region"),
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
});
