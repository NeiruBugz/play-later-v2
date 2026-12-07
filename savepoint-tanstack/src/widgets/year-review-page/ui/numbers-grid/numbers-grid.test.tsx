import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { NumbersGrid } from "./numbers-grid";

const EVENING_MINUTES = 105;

const elements = {
  queryRegion: () =>
    screen.queryByRole("region", { name: "The year in numbers" }),
  getRegion: () => screen.getByRole("region", { name: "The year in numbers" }),
  getFigures: () => {
    const region = within(elements.getRegion());
    const values = region.getAllByRole("definition");
    return region.getAllByRole("term").map((term, index) => ({
      label: term.textContent,
      value: values[index].textContent,
    }));
  },
};

describe("NumbersGrid", () => {
  describe("given a year with every figure", () => {
    function renderFullYear() {
      render(
        <NumbersGrid
          eveningMinutes={EVENING_MINUTES}
          numbers={{
            gamesPlayed: 14,
            minutesPlayed: 3720,
            started: 9,
            done: 7,
            notes: 23,
            busiestMonth: 3,
          }}
        />
      );
    }

    it("shows each figure with its one-line label", () => {
      renderFullYear();
      expect(elements.getFigures()).toEqual(
        expect.arrayContaining([
          { label: "games played", value: "14" },
          { label: "started", value: "9" },
          { label: "done", value: "7" },
          { label: "notes", value: "23" },
        ])
      );
    });

    it("shows time played in hours with the evenings it amounts to", () => {
      renderFullYear();
      expect(elements.getFigures()).toContainEqual({
        label: "About 35 evenings",
        value: "62 h",
      });
    });

    it("lays out the busiest month as a label over its value", () => {
      renderFullYear();
      expect(elements.getFigures()).toContainEqual({
        label: "Busiest month",
        value: "March",
      });
    });

    it("heads the section with one h2", () => {
      renderFullYear();
      expect(
        within(elements.getRegion()).getByRole("heading", {
          level: 2,
          name: "The year in numbers",
        })
      ).toBeVisible();
    });
  });

  describe("given Steam achievements unlocked in the year", () => {
    it("shows the count over 'achievements on Steam'", () => {
      render(
        <NumbersGrid
          eveningMinutes={EVENING_MINUTES}
          numbers={{ gamesPlayed: 2, achievements: 5 }}
        />
      );
      expect(elements.getFigures()).toContainEqual({
        label: "achievements on Steam",
        value: "5",
      });
    });

    it("reads 1 achievement on Steam for a single one", () => {
      render(
        <NumbersGrid
          eveningMinutes={EVENING_MINUTES}
          numbers={{ achievements: 1 }}
        />
      );
      expect(elements.getFigures()).toEqual([
        { label: "achievement on Steam", value: "1" },
      ]);
    });

    it("sits between notes and the busiest month", () => {
      render(
        <NumbersGrid
          eveningMinutes={EVENING_MINUTES}
          numbers={{ notes: 23, achievements: 41, busiestMonth: 3 }}
        />
      );
      expect(elements.getFigures().map(({ label }) => label)).toEqual([
        "notes",
        "achievements on Steam",
        "Busiest month",
      ]);
    });
  });

  describe("given no achievements figure", () => {
    it("shows none when the count is absent or zero", () => {
      render(
        <NumbersGrid
          eveningMinutes={EVENING_MINUTES}
          numbers={{ gamesPlayed: 2, achievements: 0 }}
        />
      );
      expect(elements.getRegion()).not.toHaveTextContent(/achievement/i);
    });
  });

  describe("given figures at zero or absent", () => {
    it("shows only the figures above zero", () => {
      render(
        <NumbersGrid
          eveningMinutes={EVENING_MINUTES}
          numbers={{
            gamesPlayed: 0,
            minutesPlayed: 0,
            started: 0,
            done: 1,
            notes: 0,
          }}
        />
      );
      expect(elements.getFigures()).toEqual([{ label: "done", value: "1" }]);
    });

    it("never writes a zero", () => {
      render(
        <NumbersGrid
          eveningMinutes={EVENING_MINUTES}
          numbers={{ gamesPlayed: 0, started: 0, done: 1, notes: 0 }}
        />
      );
      expect(elements.getRegion()).not.toHaveTextContent(/(^|\D)0(\D|$)/);
    });
  });

  describe("given the only activity was one game marked Done", () => {
    it("shows 1 done and nothing else", () => {
      render(
        <NumbersGrid eveningMinutes={EVENING_MINUTES} numbers={{ done: 1 }} />
      );
      expect(elements.getFigures()).toEqual([{ label: "done", value: "1" }]);
    });
  });

  describe("given no figures at all", () => {
    it("renders no section", () => {
      render(<NumbersGrid eveningMinutes={EVENING_MINUTES} numbers={{}} />);
      expect(elements.queryRegion()).toBeNull();
    });
  });

  describe("given Finished and Let go endings were recorded", () => {
    it("never shows a finished or let-go figure", () => {
      render(
        <NumbersGrid
          eveningMinutes={EVENING_MINUTES}
          numbers={{ gamesPlayed: 4, done: 4 }}
        />
      );
      expect(elements.getRegion()).not.toHaveTextContent(/finished|let go/i);
    });
  });
});
