import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { EmptyYear } from "./empty-year";

const OPEN_MESSAGE =
  "Nothing here yet for 2026. Your year in review fills in as you play.";
const CLOSED_MESSAGE = "Nothing was recorded for 2026.";

const elements = {
  queryOpenMessage: () => screen.queryByText(OPEN_MESSAGE),
  queryClosedMessage: () => screen.queryByText(CLOSED_MESSAGE),
};

describe("EmptyYear", () => {
  describe("given an open recap", () => {
    it("says the year fills in as the person plays", () => {
      render(<EmptyYear year={2026} isOpen />);
      expect(elements.queryOpenMessage()).toBeVisible();
      expect(elements.queryClosedMessage()).toBeNull();
    });
  });

  describe("given a closed recap", () => {
    it("says nothing was recorded", () => {
      render(<EmptyYear year={2026} isOpen={false} />);
      expect(elements.queryClosedMessage()).toBeVisible();
      expect(elements.queryOpenMessage()).toBeNull();
    });
  });

  it("is a section with its own heading, and the message is plain text", () => {
    render(<EmptyYear year={2026} isOpen />);
    const section = screen.getByRole("region", { name: "Your 2026" });
    expect(
      within(section).getByRole("heading", { level: 2, name: "Your 2026" })
    ).toBeInTheDocument();
    expect(within(section).getByText(OPEN_MESSAGE).tagName).toBe("P");
  });
});
