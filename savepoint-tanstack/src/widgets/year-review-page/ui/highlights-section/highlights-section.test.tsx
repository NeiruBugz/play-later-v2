/* eslint-disable testing-library/no-node-access -- the tint is exposed only as data attributes and custom properties on a role-less wrapper */
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import type { YearReviewContentV1 } from "@/entities/year-review";

import { HighlightsSection } from "./highlights-section";

const games: YearReviewContentV1["games"] = {
  "lib:1": {
    kind: "library",
    title: "Blue Prince",
    slug: "blue-prince",
    coverImageId: "bp1",
    tint: { hue: 250, chroma: 0.04 },
  },
  "lib:2": {
    kind: "library",
    title: "Death Stranding 2",
    slug: "death-stranding-2",
    coverImageId: "ds1",
    tint: { hue: 230, chroma: 0.04 },
  },
  "lib:3": {
    kind: "library",
    title: "Metal Gear Solid Delta",
    slug: "metal-gear-solid-delta",
    coverImageId: "mg1",
    tint: { hue: 140, chroma: 0.04 },
  },
};

const highlights: YearReviewContentV1["highlights"] = {
  first: "lib:1",
  last: "lib:2",
  mostEvenings: { gameKey: "lib:3", minutes: 1470 },
  stayedNotes: [
    { gameKey: "lib:3", localDay: "2026-11-02", text: "Newest stayed note" },
    { gameKey: "lib:1", localDay: "2026-05-02", text: "Older stayed note" },
  ],
};

const fullProps = {
  highlights,
  games,
  eveningMinutes: 105,
};

const elements = {
  getHeading: () =>
    screen.getByRole("heading", { level: 2, name: "Highlights" }),
  getGrid: () => elements.getHeading().nextElementSibling as HTMLElement,
  queryHeading: () => screen.queryByRole("heading", { level: 2 }),
  getSentence: (opening: RegExp) => screen.getByText(opening).textContent,
  getCardTint: (opening: RegExp) =>
    screen.getByText(opening).closest("[data-variant='panel']"),
  queryCardText: (text: RegExp) => screen.queryByText(text),
  getStayedNotes: () =>
    screen.getAllByText(/stayed note/).map((note) => note.textContent),
};

describe("HighlightsSection", () => {
  describe("given every highlight in an open recap", () => {
    it("opens the year with the first game", () => {
      render(<HighlightsSection {...fullProps} isOpen />);
      expect(elements.getHeading()).toBeVisible();
      expect(elements.getSentence(/Your year began with/)).toBe(
        "Your year began with Blue Prince"
      );
    });

    it("names the last game as most recent", () => {
      render(<HighlightsSection {...fullProps} isOpen />);
      expect(elements.getSentence(/Most recently:/)).toBe(
        "Most recently: Death Stranding 2"
      );
      expect(elements.queryCardText(/And ended with/)).toBeNull();
    });

    it("gives the most-evenings game its length in evenings", () => {
      render(<HighlightsSection {...fullProps} isOpen />);
      expect(screen.getByText("Most evenings")).toBeVisible();
      expect(elements.getSentence(/— About 14 evenings/)).toBe(
        "Metal Gear Solid Delta — About 14 evenings"
      );
    });

    it("sets each card on its own game's tint", () => {
      render(<HighlightsSection {...fullProps} isOpen />);
      expect(elements.getCardTint(/Your year began with/)).toHaveStyle(
        "--tint-h: 250"
      );
      expect(elements.getCardTint(/Most recently:/)).toHaveStyle(
        "--tint-h: 230"
      );
    });

    it("lists the stayed-with-you notes newest first as given", () => {
      render(<HighlightsSection {...fullProps} isOpen />);
      expect(elements.getStayedNotes()).toEqual([
        "Newest stayed note",
        "Older stayed note",
      ]);
    });
  });

  describe("given a game of the year slot", () => {
    const slot = <p data-testid="goty-slot">Pick your game of the year</p>;

    it("leads the highlights with it", () => {
      render(<HighlightsSection {...fullProps} isOpen gameOfTheYear={slot} />);
      const [firstChild] = elements.getGrid().children;
      expect(firstChild).toContainElement(screen.getByTestId("goty-slot"));
    });

    it("spans the full width of the grid", () => {
      render(<HighlightsSection {...fullProps} isOpen gameOfTheYear={slot} />);
      const [firstChild] = elements.getGrid().children;
      expect(firstChild).toHaveClass("col-span-2", "md:col-span-full");
    });

    it("shows the section when it is the only card", () => {
      render(
        <HighlightsSection
          {...fullProps}
          highlights={{ stayedNotes: [] }}
          isOpen
          gameOfTheYear={slot}
        />
      );
      expect(elements.getHeading()).toBeVisible();
      expect(screen.getByTestId("goty-slot")).toBeVisible();
    });
  });

  describe("given a closed recap", () => {
    it("says the year ended with the last game", () => {
      render(<HighlightsSection {...fullProps} isOpen={false} />);
      expect(elements.getSentence(/And ended with/)).toBe(
        "And ended with Death Stranding 2"
      );
      expect(elements.queryCardText(/Most recently/)).toBeNull();
    });
  });

  describe("given only a first game", () => {
    it("shows that card and no others", () => {
      render(
        <HighlightsSection
          {...fullProps}
          highlights={{ first: "lib:1", stayedNotes: [] }}
          isOpen
        />
      );
      expect(elements.getSentence(/Your year began with/)).toBe(
        "Your year began with Blue Prince"
      );
      expect(elements.queryCardText(/Most recently|Most evenings/)).toBeNull();
      expect(screen.queryByRole("heading", { level: 3 })).toBeNull();
    });
  });

  describe("given no highlights", () => {
    it("shows no section", () => {
      render(
        <HighlightsSection
          {...fullProps}
          highlights={{ stayedNotes: [] }}
          isOpen
        />
      );
      expect(elements.queryHeading()).toBeNull();
    });
  });

  describe("given Steam-only games behind every card", () => {
    const steamGames: YearReviewContentV1["games"] = {
      "steam:1": { kind: "steam", title: "Balatro", tint: null },
      "steam:2": { kind: "steam", title: "Hades", tint: null },
      "steam:3": { kind: "steam", title: "Vampire Survivors", tint: null },
    };

    beforeEach(() => {
      render(
        <HighlightsSection
          highlights={{
            first: "steam:1",
            last: "steam:2",
            mostEvenings: { gameKey: "steam:3", minutes: 1470 },
            stayedNotes: [
              { gameKey: "steam:1", localDay: "2026-05-02", text: "Joker run" },
            ],
          }}
          games={steamGames}
          eveningMinutes={105}
          isOpen
        />
      );
    });

    it("names each game on its card", () => {
      expect(elements.getSentence(/Your year began with/)).toBe(
        "Your year began with Balatro"
      );
      expect(elements.getSentence(/Most recently:/)).toBe(
        "Most recently: Hades"
      );
      expect(elements.getSentence(/— About 14 evenings/)).toBe(
        "Vampire Survivors — About 14 evenings"
      );
    });

    it("sets each card on the plain surface", () => {
      expect(elements.getCardTint(/Your year began with/)).toHaveAttribute(
        "data-tint",
        "off"
      );
      expect(elements.getCardTint(/Most recently:/)).toHaveAttribute(
        "data-tint",
        "off"
      );
      expect(elements.getCardTint(/— About 14 evenings/)).toHaveAttribute(
        "data-tint",
        "off"
      );
    });

    it("links to no game page", () => {
      expect(screen.queryByRole("link")).toBeNull();
    });

    it("shows the stayed note of a Steam-only game", () => {
      expect(screen.getByText("Joker run")).toBeVisible();
    });
  });
});
