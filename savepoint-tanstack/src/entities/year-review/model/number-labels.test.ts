import { describe, expect, it } from "vitest";

import { buildNumberLabels } from "./number-labels";

const EVENING_MINUTES = 105;

type Figure = { value: string; label: string };

function readAsSpecLabel(figure: Figure, separator = " ") {
  return `${figure.value}${separator}${figure.label}`;
}

describe("buildNumberLabels", () => {
  describe("given every figure", () => {
    const labels = buildNumberLabels({
      eveningMinutes: EVENING_MINUTES,
      numbers: {
        gamesPlayed: 14,
        minutesPlayed: 3720,
        started: 9,
        done: 7,
        notes: 23,
        achievements: 41,
        busiestMonth: 3,
      },
    });

    it("gives each figure a value and a label", () => {
      expect(labels).toEqual({
        gamesPlayed: { value: "14", label: "games played" },
        timePlayed: { value: "62 h", label: "About 35 evenings" },
        started: { value: "9", label: "started" },
        done: { value: "7", label: "done" },
        notes: { value: "23", label: "notes" },
        achievements: { value: "41", label: "achievements on Steam" },
        busiestMonth: { value: "March", label: "Busiest month" },
      });
    });

    it("still reads as the spec's one-line labels", () => {
      expect(readAsSpecLabel(labels.gamesPlayed!)).toBe("14 games played");
      expect(readAsSpecLabel(labels.started!)).toBe("9 started");
      expect(readAsSpecLabel(labels.done!)).toBe("7 done");
      expect(readAsSpecLabel(labels.notes!)).toBe("23 notes");
      expect(readAsSpecLabel(labels.achievements!)).toBe(
        "41 achievements on Steam"
      );
      expect(readAsSpecLabel(labels.timePlayed!, " · ")).toBe(
        "62 h · About 35 evenings"
      );
    });
  });

  describe("given figures at zero or absent", () => {
    it("leaves them out", () => {
      expect(
        buildNumberLabels({
          eveningMinutes: EVENING_MINUTES,
          numbers: { gamesPlayed: 0, minutesPlayed: 0, done: 1 },
        })
      ).toEqual({ done: { value: "1", label: "done" } });
    });
  });

  describe("given one achievement", () => {
    it("reads the singular", () => {
      expect(
        buildNumberLabels({
          eveningMinutes: EVENING_MINUTES,
          numbers: { achievements: 1 },
        }).achievements
      ).toEqual({ value: "1", label: "achievement on Steam" });
    });
  });
});
