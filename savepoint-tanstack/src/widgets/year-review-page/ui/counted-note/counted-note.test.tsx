import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { CountedNote } from "./counted-note";

const NOVEMBER_LINE =
  "Continue? began recording play dates and endings automatically in November 2026, so parts of your 2026 may be missing.";

const STEAM_COUNTING_LINE =
  "Steam hours are counted from your first sync after the year in review arrived, at the date of each sync.";
const DECEMBER_LINE = "Sync Steam before the year ends to include December.";

const elements = {
  getRegion: () => screen.getByRole("region", { name: "What's counted" }),
  getLines: () => within(elements.getRegion()).getAllByRole("listitem"),
  queryNovemberLine: () => screen.queryByText(NOVEMBER_LINE),
  querySteamCountingLine: () => screen.queryByText(STEAM_COUNTING_LINE),
  queryDecemberLine: () => screen.queryByText(DECEMBER_LINE),
};

describe("CountedNote", () => {
  describe("given the 2026 recap", () => {
    it("explains games played and time played", () => {
      render(<CountedNote year={2026} steamConnected={false} />);
      expect(elements.getRegion()).toHaveTextContent(
        '"Games played" covers games you had Playing, wrote a session for, or played on Steam.'
      );
      expect(elements.getRegion()).toHaveTextContent(
        '"Time played" is the time you logged plus Steam hours recorded at your syncs, added together.'
      );
    });

    it("says parts of 2026 may be missing", () => {
      render(<CountedNote year={2026} steamConnected={false} />);
      expect(elements.queryNovemberLine()).toBeVisible();
    });
  });

  describe("given the 2027 recap", () => {
    it("explains the figures without the November 2026 line", () => {
      render(<CountedNote year={2027} steamConnected={false} />);
      expect(elements.getLines()).toHaveLength(2);
      expect(elements.queryNovemberLine()).toBeNull();
      expect(elements.getRegion()).not.toHaveTextContent("November 2026");
    });
  });

  describe("given Steam is not connected", () => {
    it("shows no Steam counting line and no December line", () => {
      render(<CountedNote year={2026} steamConnected={false} />);
      expect(elements.querySteamCountingLine()).toBeNull();
      expect(elements.queryDecemberLine()).toBeNull();
    });
  });

  describe("given Steam is connected", () => {
    beforeEach(() => {
      render(<CountedNote year={2027} steamConnected />);
    });

    it("says when Steam hours are counted from", () => {
      expect(elements.querySteamCountingLine()).toBeVisible();
    });

    it("suggests syncing Steam before the year ends", () => {
      expect(elements.queryDecemberLine()).toBeVisible();
    });

    it("keeps the two general lines and adds only the two Steam lines", () => {
      expect(elements.getLines()).toHaveLength(4);
    });
  });
});
