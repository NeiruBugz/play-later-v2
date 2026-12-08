import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { YearReviewContentV1 } from "@/entities/year-review";

import { StayedWithYouList } from "./stayed-with-you-list";

const games: YearReviewContentV1["games"] = {
  "lib:1": {
    kind: "library",
    title: "Metal Gear Solid Delta",
    slug: "metal-gear-solid-delta",
    coverImageId: "mgs1",
    tint: { hue: 140, chroma: 0.04 },
  },
  "lib:2": {
    kind: "library",
    title: "Clair Obscur: Expedition 33",
    slug: "clair-obscur-expedition-33",
    coverImageId: "co1",
    tint: { hue: 60, chroma: 0.04 },
  },
};

const notes: YearReviewContentV1["highlights"]["stayedNotes"] = [
  {
    gameKey: "lib:1",
    localDay: "2026-03-22",
    text: "The ladder.\nEveryone talks about it.",
  },
  { gameKey: "lib:2", localDay: "2026-03-10", text: "It ended on grief." },
];

const elements = {
  getHeading: () =>
    screen.getByRole("heading", { level: 3, name: "What stayed with you" }),
  getItems: () => screen.getAllByRole("listitem"),
  getCover: (title: string) => screen.getByAltText(`Cover for ${title}`),
};

describe("StayedWithYouList", () => {
  describe("given notes handed over newest first", () => {
    it("shows each note with its game's cover, in the order given", () => {
      render(<StayedWithYouList notes={notes} games={games} />);
      const [first, second] = elements.getItems();
      expect(elements.getHeading()).toBeVisible();
      expect(first).toHaveTextContent("The ladder.");
      expect(
        within(first).getByAltText("Cover for Metal Gear Solid Delta")
      ).toBeVisible();
      expect(second).toHaveTextContent("It ended on grief.");
      expect(
        within(second).getByAltText("Cover for Clair Obscur: Expedition 33")
      ).toBeVisible();
    });

    it("keeps the line breaks of a note", () => {
      render(<StayedWithYouList notes={notes} games={games} />);
      expect(screen.getByText(/The ladder\./)).toHaveClass(
        "whitespace-pre-wrap"
      );
    });
  });

  describe("given no notes", () => {
    it("shows nothing", () => {
      const { container } = render(
        <StayedWithYouList notes={[]} games={games} />
      );
      expect(container).toBeEmptyDOMElement();
    });
  });
});
