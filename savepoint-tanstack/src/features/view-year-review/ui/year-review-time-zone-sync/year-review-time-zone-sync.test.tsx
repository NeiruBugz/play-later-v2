import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { YearReviewTimeZoneSync } from "./year-review-time-zone-sync";

const { invalidate } = vi.hoisted(() => ({ invalidate: vi.fn() }));

vi.mock("@tanstack/react-router", async () => ({
  ...(await vi.importActual<typeof import("@tanstack/react-router")>(
    "@tanstack/react-router"
  )),
  useRouter: () => ({ invalidate }),
}));

function stubDeviceTimeZone(timeZone: string) {
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
    timeZone,
  } as Intl.ResolvedDateTimeFormatOptions);
}

describe(YearReviewTimeZoneSync, () => {
  beforeEach(() => {
    invalidate.mockReset();
    document.cookie = "tz=; Path=/; Max-Age=0";
    stubDeviceTimeZone("Asia/Tokyo");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("given the server had no time zone to use", () => {
    beforeEach(() => {
      render(<YearReviewTimeZoneSync serverTimeZone={null} />);
    });

    it("writes the device time zone cookie", () => {
      expect(document.cookie).toBe("tz=Asia/Tokyo");
    });

    it("asks the router to reload once", () => {
      expect(invalidate).toHaveBeenCalledTimes(1);
    });
  });

  describe("given the server used a different time zone than the device", () => {
    beforeEach(() => {
      document.cookie = "tz=Europe/Berlin; Path=/";
      render(<YearReviewTimeZoneSync serverTimeZone="Europe/Berlin" />);
    });

    it("rewrites the cookie to the device time zone", () => {
      expect(document.cookie).toBe("tz=Asia/Tokyo");
    });

    it("asks the router to reload once", () => {
      expect(invalidate).toHaveBeenCalledTimes(1);
    });
  });

  describe("given the server used the device time zone", () => {
    beforeEach(() => {
      document.cookie = "tz=Asia/Tokyo; Path=/";
      render(<YearReviewTimeZoneSync serverTimeZone="Asia/Tokyo" />);
    });

    it("does not reload the page data", () => {
      expect(invalidate).not.toHaveBeenCalled();
    });
  });

  describe("given the page re-renders with the corrected time zone", () => {
    beforeEach(() => {
      const { rerender } = render(
        <YearReviewTimeZoneSync serverTimeZone="Europe/Berlin" />
      );
      rerender(<YearReviewTimeZoneSync serverTimeZone="Asia/Tokyo" />);
    });

    it("has reloaded only the once", () => {
      expect(invalidate).toHaveBeenCalledTimes(1);
    });
  });
});
