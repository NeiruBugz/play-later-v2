import { beforeEach, describe, expect, it, vi } from "vitest";

import { getRequestTimeZone } from "./get-request-time-zone";

const { getRequestMock } = vi.hoisted(() => ({ getRequestMock: vi.fn() }));

vi.mock("@tanstack/react-start/server", () => ({
  getRequest: getRequestMock,
}));

function requestWithCookie(cookie: string | null) {
  getRequestMock.mockReturnValue(
    new Request("http://localhost", {
      headers: cookie === null ? {} : { cookie },
    })
  );
}

describe(getRequestTimeZone, () => {
  beforeEach(() => {
    getRequestMock.mockReset();
  });

  describe("given a valid tz cookie", () => {
    it("returns the time zone", () => {
      requestWithCookie("session=abc; tz=Europe/Berlin");

      expect(getRequestTimeZone()).toBe("Europe/Berlin");
    });
  });

  describe("given no tz cookie", () => {
    it("returns null so the caller can ask the browser for it", () => {
      requestWithCookie("session=abc");

      expect(getRequestTimeZone()).toBeNull();
    });
  });

  describe("given no cookie header at all", () => {
    it("returns null", () => {
      requestWithCookie(null);

      expect(getRequestTimeZone()).toBeNull();
    });
  });

  describe("given a tz cookie that is not an IANA name", () => {
    it("falls back to UTC", () => {
      requestWithCookie("tz=Mars/Olympus");

      expect(getRequestTimeZone()).toBe("UTC");
    });
  });
});
