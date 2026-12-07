/* eslint-disable testing-library/no-node-access -- the tint is exposed only as data attributes and custom properties on a role-less wrapper */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { RecapOpening } from "./recap-opening";

const elements = {
  getTitle: () => screen.getByRole("heading", { level: 1 }),
  getSurface: () => document.querySelector("[data-variant='header']"),
};

describe("RecapOpening", () => {
  describe("given no tint", () => {
    it("sits on the plain surface", () => {
      render(<RecapOpening year={2026} />);
      expect(elements.getSurface()).toHaveAttribute("data-tint", "off");
    });
  });

  describe("given the 2026 recap", () => {
    it("names the year and the page in one heading", () => {
      render(<RecapOpening year={2026} />);
      expect(elements.getTitle()).toHaveAccessibleName(
        "2026 Your year in review"
      );
    });
  });

  describe("given a cover tint from the most-evenings game", () => {
    it("sits on that tint", () => {
      render(<RecapOpening year={2027} tint={{ hue: 140, chroma: 0.04 }} />);
      expect(elements.getSurface()).toHaveAttribute("data-tint", "on");
      expect(elements.getSurface()).toHaveStyle("--tint-h: 140");
    });

    it("still names the year and the page", () => {
      render(<RecapOpening year={2027} tint={{ hue: 140, chroma: 0.04 }} />);
      expect(elements.getTitle()).toHaveAccessibleName(
        "2027 Your year in review"
      );
    });
  });
});
