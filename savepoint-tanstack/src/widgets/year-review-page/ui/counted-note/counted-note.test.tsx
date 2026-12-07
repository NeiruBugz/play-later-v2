import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CountedNote } from "./counted-note";

const NOVEMBER_LINE =
  "Continue? began recording play dates and endings automatically in November 2026, so parts of your 2026 may be missing.";

const elements = {
  getRegion: () => screen.getByRole("region", { name: "What's counted" }),
  getLines: () => within(elements.getRegion()).getAllByRole("listitem"),
  queryNovemberLine: () => screen.queryByText(NOVEMBER_LINE),
};

describe("CountedNote", () => {
  describe("given the 2026 recap", () => {
    it("explains games played and time played", () => {
      render(<CountedNote year={2026} />);
      expect(elements.getRegion()).toHaveTextContent(
        '"Games played" covers games you had Playing, wrote a session for, or played on Steam.'
      );
      expect(elements.getRegion()).toHaveTextContent(
        '"Time played" is the time you logged plus Steam hours recorded at your syncs, added together.'
      );
    });

    it("says parts of 2026 may be missing", () => {
      render(<CountedNote year={2026} />);
      expect(elements.queryNovemberLine()).toBeVisible();
    });
  });

  describe("given the 2027 recap", () => {
    it("explains the figures without the November 2026 line", () => {
      render(<CountedNote year={2027} />);
      expect(elements.getLines()).toHaveLength(2);
      expect(elements.queryNovemberLine()).toBeNull();
      expect(elements.getRegion()).not.toHaveTextContent("November 2026");
    });
  });
});
