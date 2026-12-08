import { describe, expect, it } from "vitest";

import { resolveYearReviewAvailability } from "./availability";

const LONG_AGO = new Date("2025-03-01T12:00:00Z");

function availability(
  year: number,
  now: string,
  options: { timeZone?: string; accountCreatedAt?: Date } = {}
) {
  return resolveYearReviewAvailability({
    year,
    now: new Date(now),
    timeZone: options.timeZone ?? "UTC",
    accountCreatedAt: options.accountCreatedAt ?? LONG_AGO,
  });
}

describe("resolveYearReviewAvailability", () => {
  describe.each([
    { year: 2026, now: "2026-11-30T12:00:00Z", why: "before Dec 1" },
    { year: 2026, now: "2026-12-01T12:00:00Z", why: "", expected: "OPEN" },
    { year: 2025, now: "2026-12-15T12:00:00Z", why: "a year before 2026" },
    { year: 2027, now: "2026-12-15T12:00:00Z", why: "a future year" },
    { year: 2027, now: "2027-11-30T12:00:00Z", why: "Nov 30 2027 for 2027" },
  ])("given $year on $now", ({ year, now, why, expected }) => {
    it(`is ${expected ?? "UNAVAILABLE"}${why ? ` (${why})` : ""}`, () => {
      expect(availability(year, now)).toBe(expected ?? "UNAVAILABLE");
    });
  });

  describe("given the year has passed", () => {
    it("is CLOSED on Jan 1 of the next year", () => {
      expect(availability(2026, "2027-01-01T00:00:00Z")).toBe("CLOSED");
    });

    it("is CLOSED on Nov 30 2027 for 2026", () => {
      expect(availability(2026, "2027-11-30T12:00:00Z")).toBe("CLOSED");
    });
  });

  describe("given the account was created during the year", () => {
    it("is OPEN for a Dec 15 signup", () => {
      expect(
        availability(2026, "2026-12-20T12:00:00Z", {
          accountCreatedAt: new Date("2026-12-15T09:00:00Z"),
        })
      ).toBe("OPEN");
    });

    it("is CLOSED later for a Dec 31 signup", () => {
      expect(
        availability(2026, "2027-02-01T12:00:00Z", {
          accountCreatedAt: new Date("2026-12-31T23:59:00Z"),
        })
      ).toBe("CLOSED");
    });

    it("is UNAVAILABLE for the year before a Jan 1 signup", () => {
      expect(
        availability(2026, "2027-03-01T12:00:00Z", {
          accountCreatedAt: new Date("2027-01-01T00:00:00Z"),
        })
      ).toBe("UNAVAILABLE");
    });
  });

  describe("given the person is far from UTC", () => {
    it("is CLOSED once it is Jan 1 in UTC+14, while UTC is still Dec 31", () => {
      const now = "2026-12-31T10:30:00Z";
      expect(availability(2026, now, { timeZone: "UTC" })).toBe("OPEN");
      expect(availability(2026, now, { timeZone: "Pacific/Kiritimati" })).toBe(
        "CLOSED"
      );
    });

    it("is still OPEN after UTC Jan 1 in UTC-12, until local midnight", () => {
      const timeZone = "Etc/GMT+12";
      expect(availability(2026, "2027-01-01T06:00:00Z", { timeZone })).toBe(
        "OPEN"
      );
      expect(availability(2026, "2027-01-01T12:00:00Z", { timeZone })).toBe(
        "CLOSED"
      );
    });

    it("reads the Dec 1 start in the local time zone", () => {
      const now = "2026-12-01T05:00:00Z";
      expect(availability(2026, now, { timeZone: "UTC" })).toBe("OPEN");
      expect(availability(2026, now, { timeZone: "America/Los_Angeles" })).toBe(
        "UNAVAILABLE"
      );
    });

    it("judges a signup by the local calendar day", () => {
      const accountCreatedAt = new Date("2027-01-01T03:00:00Z");
      expect(
        availability(2026, "2027-03-01T12:00:00Z", {
          timeZone: "America/Los_Angeles",
          accountCreatedAt,
        })
      ).toBe("CLOSED");
      expect(
        availability(2026, "2027-03-01T12:00:00Z", {
          timeZone: "UTC",
          accountCreatedAt,
        })
      ).toBe("UNAVAILABLE");
    });
  });
});
