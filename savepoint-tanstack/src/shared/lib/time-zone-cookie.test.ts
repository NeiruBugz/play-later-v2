import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  readDeviceTimeZone,
  readTimeZoneCookieValue,
  writeTimeZoneCookie,
} from "./time-zone-cookie";

describe(readTimeZoneCookieValue, () => {
  it("finds the tz value among other cookies", () => {
    expect(readTimeZoneCookieValue("a=1; tz=Europe/Berlin; b=2")).toBe(
      "Europe/Berlin"
    );
  });

  it("decodes an encoded slash", () => {
    expect(readTimeZoneCookieValue("tz=Europe%2FBerlin")).toBe("Europe/Berlin");
  });

  it("returns null when there is no tz cookie", () => {
    expect(readTimeZoneCookieValue("a=1; b=2")).toBeNull();
  });

  it("returns null for an empty header", () => {
    expect(readTimeZoneCookieValue("")).toBeNull();
  });

  it("returns null when the tz cookie is empty", () => {
    expect(readTimeZoneCookieValue("tz=")).toBeNull();
  });

  it("does not match a cookie whose name only ends in tz", () => {
    expect(readTimeZoneCookieValue("xtz=Asia/Tokyo")).toBeNull();
  });
});

describe("browser time zone cookie", () => {
  beforeEach(() => {
    document.cookie = "tz=; Path=/; Max-Age=0";
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reads the device time zone as an IANA name", () => {
    expect(readDeviceTimeZone()).toBe(
      Intl.DateTimeFormat().resolvedOptions().timeZone
    );
  });

  it("writes the tz cookie readable from document.cookie", () => {
    writeTimeZoneCookie("Asia/Tokyo");

    expect(readTimeZoneCookieValue(document.cookie)).toBe("Asia/Tokyo");
  });

  it("writes a year-long, site-wide, lax cookie", () => {
    const setter = vi.spyOn(document, "cookie", "set");

    writeTimeZoneCookie("Asia/Tokyo");

    expect(setter).toHaveBeenCalledWith(
      "tz=Asia/Tokyo; Path=/; Max-Age=31536000; SameSite=Lax"
    );
  });
});
