import { describe, expect, it } from "vitest";

import { isValidTimeZone, parseTimeZone } from "./time-zone";

describe(isValidTimeZone, () => {
  it.each(["UTC", "Europe/Berlin", "America/Argentina/Buenos_Aires"])(
    "accepts the IANA name %s",
    (name) => {
      expect(isValidTimeZone(name)).toBe(true);
    }
  );

  it.each(["", "Mars/Olympus", "not a zone", "Europe/"])(
    "rejects %j",
    (name) => {
      expect(isValidTimeZone(name)).toBe(false);
    }
  );
});

describe(parseTimeZone, () => {
  describe("given a valid IANA name", () => {
    it("returns it unchanged", () => {
      expect(parseTimeZone("Asia/Tokyo")).toBe("Asia/Tokyo");
    });
  });

  describe("given an invalid name", () => {
    it("falls back to UTC", () => {
      expect(parseTimeZone("Mars/Olympus")).toBe("UTC");
    });
  });

  describe("given an empty value", () => {
    it.each(["", null, undefined])("falls back to UTC for %j", (value) => {
      expect(parseTimeZone(value)).toBe("UTC");
    });
  });
});
