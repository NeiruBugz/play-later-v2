import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { YearReviewHomeEntry as YearReviewHomeEntryData } from "@/entities/year-review";

import { YearReviewHomeEntry } from "./year-review-home-entry";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params,
    preload,
    children,
    ...rest
  }: {
    to: string;
    params: { username: string; year: string };
    preload?: false;
    children: ReactNode;
  }) => (
    <a
      href={to
        .replace("$username", params.username)
        .replace("$year", params.year)}
      data-preload={String(preload)}
      {...rest}
    >
      {children}
    </a>
  ),
}));

const unopened: YearReviewHomeEntryData = {
  year: 2026,
  handle: "ada",
  opened: false,
  tint: { hue: 140, chroma: 0.04 },
};

const opened: YearReviewHomeEntryData = { ...unopened, opened: true };

const elements = {
  getCardHeading: () =>
    screen.getByRole("heading", { name: "Your 2026 in review" }),
  queryAnyHeading: () => screen.queryByRole("heading"),
  getOpen: () => screen.getByRole("link", { name: "Open" }),
  queryOpen: () => screen.queryByRole("link", { name: "Open" }),
  getLink: () => screen.getByRole("link", { name: "Your 2026 in review" }),
  // eslint-disable-next-line testing-library/no-node-access -- the tint is exposed only as data attributes on a role-less wrapper
  getTintedSurface: (root: HTMLElement) => root.closest("[data-tint]"),
};

describe("YearReviewHomeEntry", () => {
  describe("given the recap has not been opened", () => {
    it("titles the card with the year", () => {
      render(<YearReviewHomeEntry entry={unopened} />);
      expect(elements.getCardHeading()).toBeVisible();
    });

    it("opens the year in review from the Open button", () => {
      render(<YearReviewHomeEntry entry={unopened} />);
      expect(elements.getOpen()).toHaveAttribute(
        "href",
        "/u/ada/year-in-review/2026"
      );
    });

    it("does not preload the recap, so hovering never counts as opening it", () => {
      render(<YearReviewHomeEntry entry={unopened} />);
      expect(elements.getOpen()).toHaveAttribute("data-preload", "false");
    });

    it("takes the tint of the Most evenings game", () => {
      render(<YearReviewHomeEntry entry={unopened} />);
      expect(
        elements.getTintedSurface(elements.getCardHeading())
      ).toHaveAttribute("data-tint", "on");
    });

    it("shows the plain card surface when no game has time", () => {
      render(<YearReviewHomeEntry entry={{ ...unopened, tint: null }} />);
      expect(
        elements.getTintedSurface(elements.getCardHeading())
      ).toHaveAttribute("data-tint", "off");
    });
  });

  describe("given the recap has been opened", () => {
    it("shows a one-line link in place of the card", () => {
      render(<YearReviewHomeEntry entry={opened} />);
      expect(elements.getLink()).toHaveAttribute(
        "href",
        "/u/ada/year-in-review/2026"
      );
      expect(elements.queryOpen()).toBeNull();
      expect(elements.queryAnyHeading()).toBeNull();
    });

    it("does not preload the recap", () => {
      render(<YearReviewHomeEntry entry={opened} />);
      expect(elements.getLink()).toHaveAttribute("data-preload", "false");
    });

    it("keeps the tint on the link", () => {
      render(<YearReviewHomeEntry entry={opened} />);
      expect(elements.getTintedSurface(elements.getLink())).toHaveAttribute(
        "data-tint",
        "on"
      );
    });
  });
});
