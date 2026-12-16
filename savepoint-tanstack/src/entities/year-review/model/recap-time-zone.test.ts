import { describe, expect, it } from "vitest";

import { resolveRecapNow, resolveRecapTimeZone } from "./recap-time-zone";

describe("resolveRecapTimeZone", () => {
  it("prefers the device zone of the request over the stored zone", () => {
    expect(
      resolveRecapTimeZone({
        requestTimeZone: "Pacific/Kiritimati",
        storedTimeZone: "America/Los_Angeles",
      })
    ).toBe("Pacific/Kiritimati");
  });

  it("uses the stored zone when the request has none", () => {
    expect(
      resolveRecapTimeZone({
        requestTimeZone: null,
        storedTimeZone: "America/Los_Angeles",
      })
    ).toBe("America/Los_Angeles");
  });

  it("skips an unusable zone for the next source", () => {
    expect(
      resolveRecapTimeZone({
        requestTimeZone: "Not/AZone",
        storedTimeZone: "Europe/Paris",
      })
    ).toBe("Europe/Paris");
  });

  it("is null when no source has a usable zone", () => {
    expect(
      resolveRecapTimeZone({ requestTimeZone: "", storedTimeZone: null })
    ).toBeNull();
  });
});

describe("resolveRecapNow", () => {
  const newYearInKiritimatiOnly = new Date("2026-12-31T10:30:00.000Z");

  it("reads the recap year in the device zone when it disagrees with the stored zone", () => {
    expect(
      resolveRecapNow({
        requestTimeZone: "Pacific/Kiritimati",
        storedTimeZone: "America/Los_Angeles",
        now: newYearInKiritimatiOnly,
      })
    ).toEqual({ timeZone: "Pacific/Kiritimati", year: 2027 });
  });

  it("reads the recap year in the stored zone when the request has none", () => {
    expect(
      resolveRecapNow({
        requestTimeZone: null,
        storedTimeZone: "America/Los_Angeles",
        now: newYearInKiritimatiOnly,
      })
    ).toEqual({ timeZone: "America/Los_Angeles", year: 2026 });
  });

  it("is null rather than guessing UTC near a year boundary", () => {
    expect(resolveRecapNow({ now: newYearInKiritimatiOnly })).toBeNull();
  });
});
