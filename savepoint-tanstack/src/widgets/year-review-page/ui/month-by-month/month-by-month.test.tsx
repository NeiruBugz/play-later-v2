import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { YearReviewContentV1 } from "@/entities/year-review";

import { MonthByMonth } from "./month-by-month";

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

const games: YearReviewContentV1["games"] = {
  "lib:1": {
    kind: "library",
    title: "Blue Prince",
    slug: "blue-prince",
    tint: { hue: 250, chroma: 0.04 },
  },
  "lib:2": {
    kind: "library",
    title: "Hades II",
    slug: "hades-ii",
    tint: { hue: 300, chroma: 0.04 },
  },
};

const months: YearReviewContentV1["months"] = [
  {
    month: 1,
    rows: [{ gameKey: "lib:1", parts: [{ type: "started" }], notes: [] }],
  },
  { month: 2, rows: [] },
  {
    month: 12,
    rows: [
      {
        gameKey: "lib:2",
        parts: [{ type: "steamMinutes", minutes: 360 }],
        notes: [],
      },
      { gameKey: "lib:1", parts: [{ type: "steamPlayed" }], notes: [] },
    ],
  },
];

const elements = {
  getSection: () =>
    screen.getByRole("region", { name: "The year, month by month" }),
  queryAnyMonthHeading: () => screen.queryByRole("heading", { level: 3 }),
  getMonthHeadings: () =>
    screen
      .getAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent),
  getTitlesInOrder: () =>
    screen.getAllByRole("link").map((link) => link.textContent),
};

describe("MonthByMonth", () => {
  describe("given months with activity and one without", () => {
    it("shows a heading for each month with activity, January first", () => {
      render(<MonthByMonth months={months} games={games} />);
      expect(elements.getMonthHeadings()).toEqual(["January", "December"]);
    });

    it("leaves out the month that has no rows", () => {
      render(<MonthByMonth months={months} games={games} />);
      expect(
        screen.queryByRole("heading", { level: 3, name: "February" })
      ).toBeNull();
    });

    it("lists the games month by month in the order given", () => {
      render(<MonthByMonth months={months} games={games} />);
      expect(elements.getTitlesInOrder()).toEqual([
        "Blue Prince",
        "Hades II",
        "Blue Prince",
      ]);
    });

    it("sits under one section heading", () => {
      render(<MonthByMonth months={months} games={games} />);
      expect(
        within(elements.getSection()).getByRole("heading", { level: 2 })
      ).toHaveTextContent("The year, month by month");
    });
  });

  describe("given no month with rows", () => {
    it("shows nothing at all", () => {
      render(<MonthByMonth months={[{ month: 7, rows: [] }]} games={games} />);
      expect(screen.queryByRole("region")).toBeNull();
      expect(elements.queryAnyMonthHeading()).toBeNull();
    });
  });
});
