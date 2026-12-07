import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { RecapOpening } from "./recap-opening";

const elements = {
  getTitle: () => screen.getByRole("heading", { level: 1 }),
};

describe("RecapOpening", () => {
  describe("given the 2026 recap", () => {
    it("names the year and the page in one heading", () => {
      render(<RecapOpening year={2026} />);
      expect(elements.getTitle()).toHaveAccessibleName(
        "2026 Your year in review"
      );
    });
  });

  describe("given a cover tint from the most-evenings game", () => {
    it("still names the year and the page", () => {
      render(<RecapOpening year={2027} tint={{ hue: 140, chroma: 0.04 }} />);
      expect(elements.getTitle()).toHaveAccessibleName(
        "2027 Your year in review"
      );
    });
  });
});
