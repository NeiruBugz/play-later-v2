import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TimeZoneCookie } from "./time-zone-cookie";

function stubDeviceTimeZone(timeZone: string) {
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
    timeZone,
  } as Intl.ResolvedDateTimeFormatOptions);
}

describe(TimeZoneCookie, () => {
  beforeEach(() => {
    document.cookie = "tz=; Path=/; Max-Age=0";
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("given the tz cookie is missing", () => {
    beforeEach(() => {
      stubDeviceTimeZone("Asia/Tokyo");
      render(<TimeZoneCookie />);
    });

    it("writes the device time zone", () => {
      expect(document.cookie).toBe("tz=Asia/Tokyo");
    });
  });

  describe("given the tz cookie differs from the device", () => {
    beforeEach(() => {
      document.cookie = "tz=Europe/Berlin; Path=/";
      stubDeviceTimeZone("Asia/Tokyo");
      render(<TimeZoneCookie />);
    });

    it("rewrites it to the device time zone", () => {
      expect(document.cookie).toBe("tz=Asia/Tokyo");
    });
  });

  describe("given the tz cookie already matches the device", () => {
    let setter: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      document.cookie = "tz=Asia/Tokyo; Path=/";
      stubDeviceTimeZone("Asia/Tokyo");
      setter = vi.spyOn(document, "cookie", "set");
      render(<TimeZoneCookie />);
    });

    it("leaves the cookie alone", () => {
      expect(setter).not.toHaveBeenCalled();
    });
  });
});
