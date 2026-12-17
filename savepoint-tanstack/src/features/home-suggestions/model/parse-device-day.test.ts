import { describe, expect, it } from "vitest";

import { ValidationError } from "@/shared/lib/errors";

import { parseDeviceDay } from "./parse-device-day";

const SERVER_CLOCK = new Date("2026-11-12T23:30:00.000Z");

const actions = {
  parseOnServerClock: (input: unknown) => parseDeviceDay(input, SERVER_CLOCK),
};

describe(parseDeviceDay, () => {
  describe.each([
    ["the server's UTC day", "2026-11-12"],
    ["the day before the server's UTC day (UTC-12 and west)", "2026-11-11"],
    ["the day after the server's UTC day (UTC+14 and east)", "2026-11-13"],
  ])("given %s", (_label, day) => {
    it("returns the day unchanged", () => {
      expect(actions.parseOnServerClock(day)).toBe(day);
    });
  });

  describe.each([
    ["two days before the server's UTC day", "2026-11-10"],
    ["two days after the server's UTC day", "2026-11-14"],
    ["a year ago", "2025-11-12"],
  ])("given %s", (_label, day) => {
    it("throws a ValidationError", () => {
      expect(() => actions.parseOnServerClock(day)).toThrow(ValidationError);
    });
  });

  describe.each([
    ["an impossible date", "2026-02-30", "2026-03-01T12:00:00.000Z"],
    ["February 29 in a common year", "2026-02-29", "2026-03-01T12:00:00.000Z"],
    ["month thirteen", "2026-13-01", "2027-01-01T12:00:00.000Z"],
    ["day zero", "2026-11-00", "2026-11-01T12:00:00.000Z"],
    ["day thirty-two", "2026-10-32", "2026-11-01T12:00:00.000Z"],
  ])(
    "given %s, which a lenient Date would roll into a nearby day",
    (_label, day, clock) => {
      it("throws a ValidationError", () => {
        expect(() => parseDeviceDay(day, new Date(clock))).toThrow(
          ValidationError
        );
      });
    }
  );

  describe("given a real leap day", () => {
    it("returns it", () => {
      expect(
        parseDeviceDay("2028-02-29", new Date("2028-02-29T10:00:00Z"))
      ).toBe("2028-02-29");
    });
  });

  describe.each([
    ["a day without zero padding", "2026-11-1"],
    ["a date with a time part", "2026-11-12T00:00:00.000Z"],
    ["slashes", "2026/11/12"],
    ["surrounding whitespace", " 2026-11-12 "],
    ["an empty string", ""],
    ["a number", 20261112],
    ["null", null],
    ["undefined", undefined],
  ])("given %s", (_label, input) => {
    it("throws a ValidationError", () => {
      expect(() => actions.parseOnServerClock(input)).toThrow(ValidationError);
    });
  });

  describe("given the server clock is just past midnight UTC", () => {
    it("moves the window with the clock", () => {
      const justAfterMidnight = new Date("2026-03-01T00:00:01.000Z");

      expect(parseDeviceDay("2026-02-28", justAfterMidnight)).toBe(
        "2026-02-28"
      );
      expect(() => parseDeviceDay("2026-02-27", justAfterMidnight)).toThrow(
        ValidationError
      );
    });
  });

  describe("given no clock is injected", () => {
    it("uses the current time", () => {
      expect(parseDeviceDay(new Date().toISOString().slice(0, 10))).toMatch(
        /^\d{4}-\d{2}-\d{2}$/
      );
    });
  });
});
