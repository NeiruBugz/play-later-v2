import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { YearSwitcher } from "./year-switcher";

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

const elements = {
  getNav: () => screen.getByRole("navigation", { name: "Years" }),
  queryNav: () => screen.queryByRole("navigation", { name: "Years" }),
  getYearLinks: () => within(elements.getNav()).getAllByRole("link"),
  getYearLink: (year: number) =>
    within(elements.getNav()).getByRole("link", { name: String(year) }),
};

describe("YearSwitcher", () => {
  describe("given two listed years", () => {
    beforeEach(() => {
      render(
        <YearSwitcher years={[2027, 2026]} currentYear={2027} handle="ada" />
      );
    });

    it("lists the years oldest first", () => {
      expect(elements.getYearLinks().map((link) => link.textContent)).toEqual([
        "2026",
        "2027",
      ]);
    });

    it("links each year to that year's recap", () => {
      expect(elements.getYearLink(2026)).toHaveAttribute(
        "href",
        "/u/ada/year-in-review/2026"
      );
    });

    it("marks the shown year as the current page", () => {
      expect(elements.getYearLink(2027)).toHaveAttribute(
        "aria-current",
        "page"
      );
    });

    it("does not preload any year, so hovering never closes a past year", () => {
      expect(
        elements.getYearLinks().map((link) => link.dataset.preload)
      ).toEqual(["false", "false"]);
    });

    it("leaves the other years unmarked", () => {
      expect(elements.getYearLink(2026)).not.toHaveAttribute("aria-current");
    });
  });

  describe("given a single listed year", () => {
    it("is hidden", () => {
      render(<YearSwitcher years={[2026]} currentYear={2026} handle="ada" />);
      expect(elements.queryNav()).toBeNull();
    });
  });

  describe("given no listed years", () => {
    it("is hidden", () => {
      render(<YearSwitcher years={[]} currentYear={2026} handle="ada" />);
      expect(elements.queryNav()).toBeNull();
    });
  });
});
