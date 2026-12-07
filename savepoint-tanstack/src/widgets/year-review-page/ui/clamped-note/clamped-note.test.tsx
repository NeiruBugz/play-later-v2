import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ClampedNote } from "./clamped-note";

const NOTE_TEXT = "Act II finally clicked.\nThe parry window is a rhythm game.";

function stubLayout({
  scrollHeight,
  clientHeight,
}: {
  scrollHeight: number;
  clientHeight: number;
}) {
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(
    scrollHeight
  );
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(
    clientHeight
  );
}

const elements = {
  getText: () => screen.getByText(/Act II finally clicked/),
  getDate: () => screen.getByText("11 Jan"),
  queryToggle: () =>
    screen.queryByRole("button", { name: /read more|show less/i }),
  getReadMore: () => screen.getByRole("button", { name: "Read more" }),
  getShowLess: () => screen.getByRole("button", { name: "Show less" }),
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ClampedNote", () => {
  describe("given a note written on 11 January", () => {
    it("shows its date and its text", () => {
      stubLayout({ scrollHeight: 40, clientHeight: 40 });
      render(<ClampedNote localDay="2026-01-11" text={NOTE_TEXT} />);
      expect(elements.getDate()).toBeVisible();
      expect(elements.getText()).toBeVisible();
    });

    it("marks the date as the day it was written", () => {
      stubLayout({ scrollHeight: 40, clientHeight: 40 });
      render(<ClampedNote localDay="2026-01-11" text={NOTE_TEXT} />);
      expect(elements.getDate()).toHaveAttribute("datetime", "2026-01-11");
    });
  });

  describe("given a note longer than three lines", () => {
    it("offers Read more, collapsed", () => {
      stubLayout({ scrollHeight: 120, clientHeight: 60 });
      render(<ClampedNote localDay="2026-01-11" text={NOTE_TEXT} />);
      expect(elements.getReadMore()).toHaveAttribute("aria-expanded", "false");
      expect(elements.getText()).toHaveClass("line-clamp-3");
    });

    it("opens the full note in place when Read more is tapped", async () => {
      stubLayout({ scrollHeight: 120, clientHeight: 60 });
      render(<ClampedNote localDay="2026-01-11" text={NOTE_TEXT} />);
      const textBefore = elements.getText();

      await userEvent.click(elements.getReadMore());

      expect(elements.getShowLess()).toHaveAttribute("aria-expanded", "true");
      expect(elements.getText()).toBe(textBefore);
      expect(elements.getText()).not.toHaveClass("line-clamp-3");
    });

    it("collapses again when Show less is tapped", async () => {
      stubLayout({ scrollHeight: 120, clientHeight: 60 });
      render(<ClampedNote localDay="2026-01-11" text={NOTE_TEXT} />);

      await userEvent.click(elements.getReadMore());
      await userEvent.click(elements.getShowLess());

      expect(elements.getReadMore()).toHaveAttribute("aria-expanded", "false");
      expect(elements.getText()).toHaveClass("line-clamp-3");
    });
  });

  describe("given a short note", () => {
    it("has no Read more button", () => {
      stubLayout({ scrollHeight: 40, clientHeight: 40 });
      render(<ClampedNote localDay="2026-01-11" text="Short and sweet." />);
      expect(elements.queryToggle()).toBeNull();
    });
  });
});
